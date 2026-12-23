import "server-only";
import { formatCartrackTimestamp } from "./format-timestamp";
import type { GeofenceVisit, OdometerFetchResult, PositionFetchResult, TelematicsProvider } from "./types";

const REQUEST_TIMEOUT_MS = 15_000;
/**
 * Nightly cadence is 24h; a 48h lookback window gives one run's worth of
 * slack if the previous night's cron didn't fire, without paying for a
 * much bigger window than needed.
 */
const LOOKBACK_HOURS = 48;

/**
 * Shapes taken verbatim from the real Cartrack OpenAPI spec
 * (https://developer.cartrack.com/openapi/openapi.yaml, `Vehicle` and
 * `Trips` tags) — not guessed. Odometer values in both the
 * `/vehicles/{registration}/odometer` and `/trips` responses are in
 * **metres**, confirmed by cross-checking the spec's own worked examples
 * (start/end/distance values are only internally consistent as metres).
 */
type CartrackOdometerResponse = {
  data: {
    vehicle_id: number;
    registration: string;
    /**
     * The live API returns `last_event_ts`, NOT `latest_event_ts` as the
     * OpenAPI spec's schema names it — verified against real responses for
     * both fleet vehicles on 2026-09-15. Reading the spec's name silently
     * yielded `undefined`, so every reading fell back to "now" (the moment
     * the cron ran) instead of when the bike actually last reported.
     * `terminal_serial` is read to detect tracker swaps (see sync.ts).
     */
    last_event_ts: string | null;
    terminal_serial: string | null;
    current_odometer_value: number | null;
    start_odometer_value: number | null;
    end_odometer_value: number | null;
    distance: number | null;
  } | null;
};

type CartrackTrip = {
  trip_id: number;
  end_timestamp: string | null;
  end_odometer: number | null;
};

type CartrackTripsResponse = {
  data: CartrackTrip[];
};

/** `GET /vehicles/status` (Vehicle Status tag): latest location, ignition, speed, odometer in km when asked. */
type CartrackStatusResponse = {
  data: {
    registration?: string;
    event_ts?: string | null;
    speed?: number | null;
    ignition?: boolean | null;
    odometer?: number | null;
    location?: {
      updated?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      position_description?: string | null;
    } | null;
  }[];
};

/** `GET /geofences/visits` (Geofences tag). Visits are written after a trip ends, not in real time. */
type CartrackVisitsResponse = {
  data: {
    geofence_id: string;
    geofence_name: string;
    registration?: string | null;
    enter_timestamp: string;
    exit_timestamp?: string | null;
  }[];
};

export class CartrackProvider implements TelematicsProvider {
  readonly name = "cartrack";

  constructor(
    private readonly config: {
      baseUrl: string;
      username: string;
      password: string;
    },
  ) {}

  private authHeader(): string {
    const token = Buffer.from(`${this.config.username}:${this.config.password}`).toString(
      "base64",
    );
    return `Basic ${token}`;
  }

  private async request<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = new URL(`${this.config.baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: { Authorization: this.authHeader(), Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Cartrack API returned ${res.status}: ${body.slice(0, 300)}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  async fetchPosition(registration: string): Promise<PositionFetchResult> {
    try {
      const res = await this.request<CartrackStatusResponse>("/vehicles/status", {
        "filter[registration]": registration,
        odometer_in_km: "true",
      });
      // The filter is a case-insensitive partial match, so pick the exact registration.
      const row = (Array.isArray(res.data) ? res.data : []).find(
        (r) => r.registration?.toUpperCase() === registration.toUpperCase(),
      );
      const loc = row?.location;
      if (!row || typeof loc?.latitude !== "number" || typeof loc?.longitude !== "number") {
        return { ok: false, error: "Cartrack has no position for this vehicle yet." };
      }
      return {
        ok: true,
        latitude: loc.latitude,
        longitude: loc.longitude,
        description: loc.position_description ?? null,
        ignition: row.ignition ?? null,
        speedKmh: row.speed ?? null,
        odometerKm: typeof row.odometer === "number" ? Math.round(row.odometer) : null,
        eventAt: parseTimestamp(loc.updated) ?? parseTimestamp(row.event_ts) ?? new Date(),
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async fetchGeofenceVisits(
    registration: string,
    from: Date,
    to: Date,
  ): Promise<{ ok: true; visits: GeofenceVisit[] } | { ok: false; error: string }> {
    try {
      const visits: GeofenceVisit[] = [];
      for (let page = 1; page <= 5; page++) {
        const res = await this.request<CartrackVisitsResponse>("/geofences/visits", {
          "filter[registration]": registration,
          "filter[enter_timestamp]": formatCartrackTimestamp(from),
          "filter[exit_timestamp]": formatCartrackTimestamp(to),
          page: String(page),
          limit: "100",
        });
        const rows = Array.isArray(res.data) ? res.data : [];
        for (const v of rows) {
          const enteredAt = parseTimestamp(v.enter_timestamp);
          if (!enteredAt || !v.geofence_id) continue;
          visits.push({
            geofenceId: v.geofence_id,
            geofenceName: v.geofence_name,
            enteredAt,
            exitedAt: parseTimestamp(v.exit_timestamp ?? null),
          });
        }
        if (rows.length < 100) break;
      }
      return { ok: true, visits };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async fetchOdometerReading(registration: string): Promise<OdometerFetchResult> {
    const end = new Date();
    const start = new Date(end.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000);
    const params = {
      start_timestamp: formatCartrackTimestamp(start),
      end_timestamp: formatCartrackTimestamp(end),
    };

    let odometerResponse: CartrackOdometerResponse;
    try {
      odometerResponse = await this.request<CartrackOdometerResponse>(
        `/vehicles/${encodeURIComponent(registration)}/odometer`,
        params,
      );
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }

    const meters = odometerResponse.data?.current_odometer_value;
    if (typeof meters === "number") {
      return {
        ok: true,
        km: Math.round(meters / 1000),
        recordedAt: parseTimestamp(odometerResponse.data?.last_event_ts) ?? end,
        deviceId: odometerResponse.data?.terminal_serial ?? null,
        raw: odometerResponse,
      };
    }

    // §5 fallback: odometer field not exposed -> sum/derive from trips.
    // We use the most recent trip's absolute end_odometer rather than
    // summing trip_distance deltas, since that doesn't need a known
    // starting baseline to add onto.
    try {
      const tripsResponse = await this.request<CartrackTripsResponse>(
        `/trips/${encodeURIComponent(registration)}`,
        params,
      );
      const latestWithOdometer = [...tripsResponse.data]
        .filter((t) => typeof t.end_odometer === "number")
        .sort((a, b) => (b.end_timestamp ?? "").localeCompare(a.end_timestamp ?? ""))[0];

      if (latestWithOdometer && typeof latestWithOdometer.end_odometer === "number") {
        return {
          ok: true,
          km: Math.round(latestWithOdometer.end_odometer / 1000),
          recordedAt: parseTimestamp(latestWithOdometer.end_timestamp) ?? end,
          // The trips endpoint doesn't carry a terminal serial; the
          // odometer response may still have one from the same call.
          deviceId: odometerResponse.data?.terminal_serial ?? null,
          raw: { odometerResponse, tripsResponse },
        };
      }

      return {
        ok: false,
        error: "No odometer data from Cartrack (odometer and trips both empty for this period).",
        raw: { odometerResponse, tripsResponse },
      };
    } catch (error) {
      return {
        ok: false,
        error: `Odometer unavailable; trips fallback also failed: ${error instanceof Error ? error.message : String(error)}`,
        raw: odometerResponse,
      };
    }
  }
}

function parseTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Reads CARTRACK_* env vars and builds the real client. Throws if unconfigured. */
export function createCartrackProviderFromEnv(): CartrackProvider {
  const baseUrl = process.env.CARTRACK_BASE_URL;
  const username = process.env.CARTRACK_USERNAME;
  const password = process.env.CARTRACK_PASSWORD;
  if (!baseUrl || !username || !password) {
    throw new Error(
      "CARTRACK_BASE_URL, CARTRACK_USERNAME, and CARTRACK_PASSWORD must all be set.",
    );
  }
  return new CartrackProvider({ baseUrl, username, password });
}
