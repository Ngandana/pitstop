import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bikePositions, geofenceVisits } from "@/db/schema";
import { detectMoveWithoutEngine } from "./position";
import type { TelematicsProvider } from "./types";

/**
 * After the odometer sync: store where the bike was last seen, spot a move with
 * no engine running, and keep a dated record of every geofence (no-go zone) entry
 * in the last 24 hours. Failures here never affect the mileage sync; they are
 * only logged, and the page shows the last good position.
 */
export async function syncBikePositionAndVisits(params: {
  bike: { id: string; orgId: string; registration: string; cartrackVehicleId: string | null };
  provider: TelematicsProvider;
  now?: Date;
}): Promise<{ position: "updated" | "skipped" | "failed"; newVisits: number }> {
  const { bike, provider } = params;
  const now = params.now ?? new Date();
  const result = { position: "skipped" as "updated" | "skipped" | "failed", newVisits: 0 };
  if (!bike.cartrackVehicleId) return result;

  if (provider.fetchPosition) {
    const pos = await provider.fetchPosition(bike.cartrackVehicleId);
    if (!pos.ok) {
      console.error(`Position sync failed for ${bike.registration}: ${pos.error}`);
      result.position = "failed";
    } else {
      const previous = await db.query.bikePositions.findFirst({ where: eq(bikePositions.bikeId, bike.id) });
      const moved = detectMoveWithoutEngine({
        previous: previous ? { lat: previous.latitude, lng: previous.longitude, odometerKm: await lastKm(previous) } : null,
        next: { lat: pos.latitude, lng: pos.longitude, odometerKm: pos.odometerKm },
      });
      const values = {
        orgId: bike.orgId,
        latitude: pos.latitude,
        longitude: pos.longitude,
        description: pos.description,
        ignition: pos.ignition,
        speedKmh: pos.speedKmh,
        eventAt: pos.eventAt,
        fetchedAt: now,
        lastOdometerKm: pos.odometerKm,
        // Keep an earlier alert until a newer one replaces it.
        movedWithoutEngineAt: moved !== null ? now : (previous?.movedWithoutEngineAt ?? null),
        movedWithoutEngineMeters: moved !== null ? moved : (previous?.movedWithoutEngineMeters ?? null),
      };
      await db
        .insert(bikePositions)
        .values({ bikeId: bike.id, ...values })
        .onConflictDoUpdate({ target: bikePositions.bikeId, set: values });
      result.position = "updated";
    }
  }

  if (provider.fetchGeofenceVisits) {
    const visits = await provider.fetchGeofenceVisits(bike.cartrackVehicleId, new Date(now.getTime() - 24 * 3600_000), now);
    if (!visits.ok) {
      console.error(`Geofence visit sync failed for ${bike.registration}: ${visits.error}`);
    } else if (visits.visits.length > 0) {
      const inserted = await db
        .insert(geofenceVisits)
        .values(
          visits.visits.map((v) => ({
            orgId: bike.orgId,
            bikeId: bike.id,
            geofenceId: v.geofenceId,
            geofenceName: v.geofenceName,
            enteredAt: v.enteredAt,
            exitedAt: v.exitedAt,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: geofenceVisits.id });
      result.newVisits = inserted.length;
    }
  }
  return result;
}

async function lastKm(previous: { lastOdometerKm: number | null }): Promise<number | null> {
  return previous.lastOdometerKm;
}
