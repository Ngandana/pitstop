import "server-only";
import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikePositions, bikes, drivers, geofenceVisits } from "@/db/schema";

export type BikePosition = {
  latitude: number;
  longitude: number;
  description: string | null;
  ignition: boolean | null;
  eventAt: Date;
  movedWithoutEngineAt: Date | null;
  movedWithoutEngineMeters: number | null;
};

export async function getBikePosition(orgId: string, bikeId: string): Promise<BikePosition | null> {
  const row = await db.query.bikePositions.findFirst({
    where: and(eq(bikePositions.bikeId, bikeId), eq(bikePositions.orgId, orgId)),
  });
  return row ?? null;
}

export type ZoneVisit = {
  id: string;
  geofenceName: string;
  enteredAt: Date;
  exitedAt: Date | null;
  bikeId: string;
  registration?: string;
  /** Whoever held the bike when it went in. */
  driverId: string | null;
  driverName: string | null;
};

type Held = { bikeId: string; driverId: string; driverName: string; from: Date; to: Date | null };

function holder(held: Held[], bikeId: string, at: Date) {
  return held.find((h) => h.bikeId === bikeId && h.from <= at && (h.to === null || at <= h.to)) ?? null;
}

async function heldFor(orgId: string, bikeIds: string[]): Promise<Held[]> {
  if (bikeIds.length === 0) return [];
  const rows = await db
    .select({
      bikeId: assignments.bikeId,
      driverId: assignments.driverId,
      driverName: drivers.fullName,
      from: assignments.startedAt,
      to: assignments.endedAt,
    })
    .from(assignments)
    .innerJoin(drivers, eq(drivers.id, assignments.driverId))
    .where(and(eq(assignments.orgId, orgId), inArray(assignments.bikeId, bikeIds)));
  return rows;
}

export async function getZoneVisitsForBike(orgId: string, bikeId: string, limit = 25): Promise<ZoneVisit[]> {
  const rows = await db
    .select()
    .from(geofenceVisits)
    .where(and(eq(geofenceVisits.orgId, orgId), eq(geofenceVisits.bikeId, bikeId)))
    .orderBy(desc(geofenceVisits.enteredAt))
    .limit(limit);
  const held = await heldFor(orgId, [bikeId]);
  return rows.map((r) => {
    const h = holder(held, r.bikeId, r.enteredAt);
    return { id: r.id, geofenceName: r.geofenceName, enteredAt: r.enteredAt, exitedAt: r.exitedAt, bikeId: r.bikeId, driverId: h?.driverId ?? null, driverName: h?.driverName ?? null };
  });
}

/** Every zone entry made while this driver held a bike. */
export async function getZoneVisitsForDriver(orgId: string, driverId: string, limit = 25): Promise<ZoneVisit[]> {
  const mine = await db
    .select({ bikeId: assignments.bikeId, from: assignments.startedAt, to: assignments.endedAt })
    .from(assignments)
    .where(and(eq(assignments.orgId, orgId), eq(assignments.driverId, driverId)));
  if (mine.length === 0) return [];
  const visitRows = await db
    .select({ v: geofenceVisits, registration: bikes.registration })
    .from(geofenceVisits)
    .innerJoin(bikes, eq(bikes.id, geofenceVisits.bikeId))
    .where(and(eq(geofenceVisits.orgId, orgId), inArray(geofenceVisits.bikeId, [...new Set(mine.map((m) => m.bikeId))])))
    .orderBy(desc(geofenceVisits.enteredAt));
  const visits = visitRows.map((r) => ({ ...r.v, registration: r.registration }));
  return visits
    .filter((v) => mine.some((m) => m.bikeId === v.bikeId && m.from <= v.enteredAt && (m.to === null || v.enteredAt <= m.to)))
    .slice(0, limit)
    .map((v) => ({ id: v.id, geofenceName: v.geofenceName, enteredAt: v.enteredAt, exitedAt: v.exitedAt, bikeId: v.bikeId, registration: v.registration, driverId, driverName: null }));
}

export type RecentSignals = {
  zoneEntries: Map<string, { count: number; latestName: string; latestAt: Date }>;
  movedWithoutEngine: Map<string, { at: Date; meters: number }>;
};

/** Zone entries and engine-off moves from the last few days, per bike, for Today. */
export async function getRecentTrackingSignals(orgId: string, days = 3): Promise<RecentSignals> {
  const since = new Date(Date.now() - days * 86_400_000);
  const [visits, moves] = await Promise.all([
    db
      .select()
      .from(geofenceVisits)
      .where(and(eq(geofenceVisits.orgId, orgId), gte(geofenceVisits.enteredAt, since)))
      .orderBy(desc(geofenceVisits.enteredAt)),
    db
      .select()
      .from(bikePositions)
      .where(and(eq(bikePositions.orgId, orgId), isNotNull(bikePositions.movedWithoutEngineAt), gte(bikePositions.movedWithoutEngineAt, since))),
  ]);
  const zoneEntries: RecentSignals["zoneEntries"] = new Map();
  for (const v of visits) {
    const cur = zoneEntries.get(v.bikeId);
    if (cur) cur.count += 1;
    else zoneEntries.set(v.bikeId, { count: 1, latestName: v.geofenceName, latestAt: v.enteredAt });
  }
  const movedWithoutEngine: RecentSignals["movedWithoutEngine"] = new Map();
  for (const m of moves) {
    if (m.movedWithoutEngineAt && m.movedWithoutEngineMeters)
      movedWithoutEngine.set(m.bikeId, { at: m.movedWithoutEngineAt, meters: m.movedWithoutEngineMeters });
  }
  return { zoneEntries, movedWithoutEngine };
}
