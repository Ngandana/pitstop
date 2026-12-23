import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, cardStates, drivers, plannedServices, serviceTypes } from "@/db/schema";
import type { bikeStatusEnum } from "@/db/schema";
import { getRecentTrackingSignals } from "@/lib/queries/tracking";
import { daysUntil, hasBikeStalled, type OdometerPoint } from "@/lib/action-items";
import { getServiceStatusesForOrg } from "@/lib/queries/servicing";
import { getDriverBalances } from "@/lib/queries/money";
import { getCurrentOrg } from "@/lib/queries/org";
import type { ServiceStatus } from "@/lib/servicing/due-calc";

export type TodayBike = {
  id: string;
  registration: string;
  make: string;
  model: string;
  status: (typeof bikeStatusEnum.enumValues)[number];
  driverName: string | null;
  latestOdometerKm: number | null;
  latestOdometerAt: Date | null;
  nextService: {
    label: string;
    status: ServiceStatus;
    kmRemaining: number | null;
    remainingText: string | null;
  } | null;
};

export type ServiceLine = {
  scheduleId: string;
  label: string;
  status: Extract<ServiceStatus, "warning" | "due" | "overdue">;
  /** The driving rule's own figure, e.g. "34 days over" or "310 km left". */
  remainingText: string | null;
};

export type PlannedLine = {
  plannedId: string;
  label: string;
  plannedFor: string;
  /** 0 = today, negative = the planned day has passed without it being logged. */
  daysUntil: number;
  note: string | null;
};

type CardMeta = {
  /** Stable key for the sent / snooze state, e.g. "bike:<uuid>". */
  cardKey: string;
  lastSentAt: Date | null;
  snoozedUntil: Date | null;
  /** Lower sorts first. */
  rank: number;
};

export type BikeCard = CardMeta & {
  kind: "bike";
  bikeId: string;
  registration: string;
  /** Only set when a driver is currently riding this bike. */
  driverId: string | null;
  driverName: string | null;
  phoneE164: string | null;
  services: ServiceLine[];
  planned: PlannedLine[];
  stalledSince: Date | null;
  /** Tracker evidence from the last few days; shown to the owner only, never put in the driver message. */
  movedWithoutEngine: { at: Date; meters: number } | null;
  zoneEntry: { count: number; name: string; at: Date } | null;
  /** Rent-to-own: servicing is the driver's cost and job. */
  driverPaysService: boolean;
};

export type DriverCard = CardMeta & {
  kind: "driver";
  driverId: string;
  driverName: string;
  phoneE164: string;
  /** The open assignment, if any — what a payment is recorded against. */
  assignmentId: string | null;
  bikeRegistration: string | null;
  weeklyRentCents: number;
  /** Weekday number (0 = Sunday) the weekly rent falls due, from the open assignment. */
  payDay: number | null;
  arrears: { balanceCents: number; daysInArrears: number; weeksBehind: number } | null;
  /** Deposit still to come on the open assignment, once a rent period has ended. */
  depositOutstandingCents: number;
  licence: { expiresOn: string; daysUntil: number } | null;
};

export type TodayCard = BikeCard | DriverCard;

export type TodayData = {
  orgName: string | null;
  bikes: TodayBike[];
  /** Cards that need attention now, most urgent first. */
  cards: TodayCard[];
  /** Cards the owner has snoozed past today. */
  snoozed: TodayCard[];
};

export type StalledBike = { bikeId: string; registration: string; lastReadingAt: Date };

/** The last `perBike` odometer readings for every bike in the org, in a single query. */
export async function recentReadingsByBike(orgId: string, perBike = 10): Promise<Map<string, OdometerPoint[]>> {
  const rows = (await db.execute(sql`
    select bike_id, reading_km, recorded_at from (
      select bike_id, reading_km, recorded_at,
             row_number() over (partition by bike_id order by recorded_at desc) as rn
      from odometer_readings where org_id = ${orgId}
    ) t where rn <= ${perBike}
    order by bike_id, recorded_at desc
  `)) as unknown as { bike_id: string; reading_km: number; recorded_at: string | Date }[];
  const map = new Map<string, OdometerPoint[]>();
  for (const r of rows) {
    const list = map.get(r.bike_id) ?? [];
    list.push({ km: Number(r.reading_km), at: new Date(r.recorded_at) });
    map.set(r.bike_id, list);
  }
  return map;
}

/**
 * Bikes with an open assignment whose odometer hasn't moved in 48h+
 * (§5's "bike hasn't moved" trigger). Shared by Today, the weekly report
 * and the reminder generator so the rule lives in one place.
 */
export async function getStalledBikes(orgId: string, now: Date): Promise<StalledBike[]> {
  const [bikeRows, openRows, readings] = await Promise.all([
    db.query.bikes.findMany({ where: and(eq(bikes.orgId, orgId), isNull(bikes.deletedAt)) }),
    db
      .select({ bikeId: assignments.bikeId })
      .from(assignments)
      .where(and(eq(assignments.orgId, orgId), isNull(assignments.endedAt))),
    recentReadingsByBike(orgId),
  ]);
  const assigned = new Set(openRows.map((r) => r.bikeId));

  const result: StalledBike[] = [];
  for (const bike of bikeRows) {
    if (!assigned.has(bike.id)) continue;
    const r = readings.get(bike.id) ?? [];
    if (r.length === 0) continue;
    if (hasBikeStalled(r, now)) result.push({ bikeId: bike.id, registration: bike.registration, lastReadingAt: r[0].at });
  }
  return result;
}

/** Everything the Today screen needs, from a handful of bulk queries. */
export async function getTodayData(): Promise<TodayData> {
  return getTodayDataForOrg(await getCurrentOrg());
}

export async function getTodayDataForOrg(org: { id: string; name: string | null }): Promise<TodayData> {
  const now = new Date();

  const [bikeRows, openAssignments, activeDrivers, readingsByBike, serviceByBike, balances, plans, states, signals] =
    await Promise.all([
      db.query.bikes.findMany({
        where: and(eq(bikes.orgId, org.id), isNull(bikes.deletedAt)),
        orderBy: (fields, { asc }) => [asc(fields.registration)],
      }),
      db
        .select({
          id: assignments.id,
          bikeId: assignments.bikeId,
          driverId: drivers.id,
          driverName: drivers.fullName,
          phoneE164: drivers.phoneE164,
          weeklyRentCents: assignments.weeklyRentCents,
          rentDueWeekday: assignments.rentDueWeekday,
          agreementType: assignments.agreementType,
          bikeRegistration: bikes.registration,
        })
        .from(assignments)
        .innerJoin(drivers, eq(drivers.id, assignments.driverId))
        .innerJoin(bikes, eq(bikes.id, assignments.bikeId))
        .where(and(eq(assignments.orgId, org.id), isNull(assignments.endedAt))),
      db.query.drivers.findMany({
        where: and(eq(drivers.orgId, org.id), isNull(drivers.deletedAt), isNull(drivers.endedAt)),
      }),
      recentReadingsByBike(org.id),
      getServiceStatusesForOrg(org.id),
      getDriverBalances(org.id),
      db
        .select({
          id: plannedServices.id,
          bikeId: plannedServices.bikeId,
          label: serviceTypes.label,
          plannedFor: plannedServices.plannedFor,
          note: plannedServices.note,
        })
        .from(plannedServices)
        .innerJoin(serviceTypes, eq(serviceTypes.id, plannedServices.serviceTypeId))
        .where(
          and(eq(plannedServices.orgId, org.id), isNull(plannedServices.doneAt), isNull(plannedServices.cancelledAt)),
        ),
      db.select().from(cardStates).where(eq(cardStates.orgId, org.id)),
      getRecentTrackingSignals(org.id),
    ]);

  const stateByKey = new Map(states.map((s) => [s.cardKey, s]));
  const meta = (cardKey: string, rank: number): CardMeta => {
    const s = stateByKey.get(cardKey);
    return { cardKey, rank, lastSentAt: s?.lastSentAt ?? null, snoozedUntil: s?.snoozedUntil ?? null };
  };

  const assignmentByBike = new Map(openAssignments.map((a) => [a.bikeId, a]));
  const assignmentByDriver = new Map(openAssignments.map((a) => [a.driverId, a]));

  // ---- Fleet overview rows ----
  const bikeDetails: TodayBike[] = bikeRows.map((bike) => {
    const readings = readingsByBike.get(bike.id) ?? [];
    const latest = readings[0];
    const next = serviceByBike.get(bike.id)?.[0];
    return {
      id: bike.id,
      registration: bike.registration,
      make: bike.make,
      model: bike.model,
      status: bike.status,
      driverName: assignmentByBike.get(bike.id)?.driverName ?? null,
      latestOdometerKm: latest?.km ?? null,
      latestOdometerAt: latest?.at ?? null,
      nextService: next
        ? { label: next.label, status: next.status, kmRemaining: next.kmRemaining, remainingText: next.remainingText }
        : null,
    };
  });

  // ---- One card per bike ----
  const cards: TodayCard[] = [];
  const SERVICE_RANK = { overdue: 10, due: 11, warning: 30 } as const;

  for (const bike of bikeRows) {
    const assignment = assignmentByBike.get(bike.id) ?? null;
    const services: ServiceLine[] = (serviceByBike.get(bike.id) ?? [])
      .filter((s): s is typeof s & { status: ServiceLine["status"] } => s.status !== "ok")
      .map((s) => ({ scheduleId: s.scheduleId, label: s.label, status: s.status, remainingText: s.remainingText }));

    const planned: PlannedLine[] = plans
      .filter((p) => p.bikeId === bike.id)
      .map((p) => ({
        plannedId: p.id,
        label: p.label,
        plannedFor: p.plannedFor,
        daysUntil: daysUntil(new Date(`${p.plannedFor}T00:00:00Z`), now),
        note: p.note,
      }))
      .filter((p) => p.daysUntil <= 3);

    const readings = readingsByBike.get(bike.id) ?? [];
    const stalledSince = assignment && readings.length > 0 && hasBikeStalled(readings, now) ? readings[0].at : null;

    const moved = assignment ? signals.movedWithoutEngine.get(bike.id) ?? null : null;
    const zone = assignment ? signals.zoneEntries.get(bike.id) ?? null : null;
    const zoneEntry = zone ? { count: zone.count, name: zone.latestName, at: zone.latestAt } : null;

    if (services.length === 0 && planned.length === 0 && !stalledSince && !moved && !zoneEntry) continue;

    const worst = services[0]?.status;
    let rank = 40;
    if (worst) rank = SERVICE_RANK[worst];
    if (planned.some((p) => p.daysUntil < 0)) rank = Math.min(rank, 12);
    else if (planned.length > 0) rank = Math.min(rank, 35);
    if (stalledSince) rank = Math.min(rank, 25);
    if (moved) rank = Math.min(rank, 8);
    if (zoneEntry) rank = Math.min(rank, 14);

    cards.push({
      ...meta(`bike:${bike.id}`, rank),
      kind: "bike",
      bikeId: bike.id,
      registration: bike.registration,
      driverId: assignment?.driverId ?? null,
      driverName: assignment?.driverName ?? null,
      phoneE164: assignment?.phoneE164 ?? null,
      services,
      planned,
      stalledSince,
      movedWithoutEngine: moved,
      zoneEntry,
      driverPaysService: assignment?.agreementType === "rent_to_own",
    });
  }

  // ---- One card per driver ----
  for (const driver of activeDrivers) {
    const balance = balances.get(driver.id);
    const assignment = assignmentByDriver.get(driver.id) ?? null;

    const arrears =
      balance && balance.daysInArrears > 0
        ? { balanceCents: balance.balanceCents, daysInArrears: balance.daysInArrears, weeksBehind: balance.weeksBehind }
        : null;
    const depositOutstandingCents = balance?.depositOutstandingCents ?? 0;

    let licence: DriverCard["licence"] = null;
    if (driver.licenceExpiresOn) {
      const days = daysUntil(new Date(`${driver.licenceExpiresOn}T00:00:00Z`), now);
      if (days <= 60) licence = { expiresOn: driver.licenceExpiresOn, daysUntil: days };
    }

    if (!arrears && depositOutstandingCents === 0 && !licence) continue;

    let rank = 50;
    if (arrears) rank = arrears.weeksBehind >= 2 ? 5 : arrears.daysInArrears >= 14 ? 13 : 20;
    if (depositOutstandingCents > 0) rank = Math.min(rank, 22);
    if (licence) rank = Math.min(rank, licence.daysUntil <= 7 ? 15 : 45);

    cards.push({
      ...meta(`driver:${driver.id}`, rank - (arrears ? Math.min(arrears.daysInArrears, 99) / 1000 : 0)),
      kind: "driver",
      driverId: driver.id,
      driverName: driver.fullName,
      phoneE164: driver.phoneE164,
      assignmentId: assignment?.id ?? null,
      bikeRegistration: assignment?.bikeRegistration ?? null,
      weeklyRentCents: assignment?.weeklyRentCents ?? 0,
      payDay: assignment?.rentDueWeekday ?? null,
      arrears,
      depositOutstandingCents,
      licence,
    });
  }

  cards.sort((a, b) => a.rank - b.rank);

  const live: TodayCard[] = [];
  const snoozed: TodayCard[] = [];
  for (const c of cards) (c.snoozedUntil && c.snoozedUntil > now ? snoozed : live).push(c);

  return { orgName: org.name, bikes: bikeDetails, cards: live, snoozed };
}
