/**
 * Provider abstraction for pulling a bike's current odometer reading from
 * a telematics vendor. Cartrack today; §5 wants this swappable, so the
 * nightly sync (src/app/api/cron/mileage-sync/route.ts) only ever talks
 * to this interface, never to Cartrack's client directly.
 */
export type OdometerFetchResult =
  | {
      ok: true;
      km: number;
      recordedAt: Date;
      /**
       * Identifier of the physical tracker that produced this reading, when
       * the provider exposes one. A swapped tracker restarts its odometer
       * from ~0, which reads as a backwards jump; sync.ts uses this to tell
       * that apart from a genuine bad reading. Null when unknown.
       */
      deviceId: string | null;
      raw: unknown;
    }
  | { ok: false; error: string; raw?: unknown };

export type PositionFetchResult =
  | {
      ok: true;
      latitude: number;
      longitude: number;
      description: string | null;
      ignition: boolean | null;
      speedKmh: number | null;
      /** Odometer at that moment, in whole km, when the provider reports it. */
      odometerKm: number | null;
      eventAt: Date;
    }
  | { ok: false; error: string };

export type GeofenceVisit = { geofenceId: string; geofenceName: string; enteredAt: Date; exitedAt: Date | null };

export interface TelematicsProvider {
  readonly name: string;
  /** Last known position. Optional: a provider without it simply shows no "last seen". */
  fetchPosition?(vehicleId: string): Promise<PositionFetchResult>;
  /** Geofence entries/exits between two instants (Cartrack limits this to 24 hours per call). */
  fetchGeofenceVisits?(vehicleId: string, from: Date, to: Date): Promise<{ ok: true; visits: GeofenceVisit[] } | { ok: false; error: string }>;
  /** `vehicleId` is whatever the provider uses to identify a vehicle — for Cartrack, its registration. */
  fetchOdometerReading(vehicleId: string): Promise<OdometerFetchResult>;
}
