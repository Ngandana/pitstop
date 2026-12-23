import { and, asc, desc, eq, gte, isNull, lt, lte, or } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/db";
import {
  assignments,
  bikes,
  drivers,
  odometerReadings,
  payments,
  plannedServices,
  rentCharges,
  serviceTypes,
  services,
} from "@/db/schema";
import type { WeeklyReportPayload } from "@/lib/email/templates";
import { getDriverBalances } from "@/lib/queries/money";
import { getStalledBikes } from "@/lib/queries/today";

const TZ = "Africa/Johannesburg";
const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Same ceiling the nightly sync applies (see src/lib/telematics/validate-odometer.ts). */
const MAX_KM_PER_DAY = 500;

export function addDaysToDate(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** SAST midnight at the start of a calendar day, as an instant. */
function startOfDaySAST(date: string): Date {
  return new Date(`${date}T00:00:00+02:00`);
}

/**
 * The report week runs Tuesday to Monday. Returns the start (a Tuesday) of the most
 * recent *completed* week: on a Tuesday that is the week that ended yesterday.
 */
export function latestCompletedWeekStart(now = new Date()): string {
  const today = formatInTimeZone(now, TZ, "yyyy-MM-dd");
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const sinceTuesday = (weekday - 2 + 7) % 7;
  return addDaysToDate(today, -sinceTuesday - 7);
}

/** Snaps any date to the Tuesday that starts its report week. */
export function weekStartFor(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDaysToDate(date, -((weekday - 2 + 7) % 7));
}

/** Distance, money and service activity for one Tuesday-to-Monday week. */
export async function getWeeklyReport(orgId: string, weekStart: string): Promise<WeeklyReportPayload> {
  const weekEnd = addDaysToDate(weekStart, 6);
  const from = startOfDaySAST(weekStart);
  const to = startOfDaySAST(addDaysToDate(weekStart, 7)); // exclusive
  const now = new Date();

  const bikeRows = await db.query.bikes.findMany({
    where: and(eq(bikes.orgId, orgId), isNull(bikes.deletedAt)),
    orderBy: asc(bikes.registration),
  });

  const bikeLines = await Promise.all(
    bikeRows.map(async (bike) => {
      // Distance = the sum of sensible steps between consecutive readings, starting from the
      // last reading before the week.
      //  - A step that goes backwards, or covers more than MAX_KM_PER_DAY for the time that
      //    passed (the sync's own plausibility limit, e.g. a 0 km handover entry followed by
      //    thousands), is skipped. So is any step after a deliberate override (tracker swap).
      //  - A step that spans several days (e.g. while syncing was down) is spread evenly over
      //    those days, and only the part inside this week is counted.
      const [before] = await db
        .select({ km: odometerReadings.readingKm, at: odometerReadings.recordedAt })
        .from(odometerReadings)
        .where(and(eq(odometerReadings.bikeId, bike.id), lt(odometerReadings.recordedAt, from)))
        .orderBy(desc(odometerReadings.recordedAt))
        .limit(1);
      const inWeek = await db
        .select({
          km: odometerReadings.readingKm,
          at: odometerReadings.recordedAt,
          override: odometerReadings.overrideFlag,
        })
        .from(odometerReadings)
        .where(
          and(eq(odometerReadings.bikeId, bike.id), gte(odometerReadings.recordedAt, from), lt(odometerReadings.recordedAt, to)),
        )
        .orderBy(asc(odometerReadings.recordedAt));

      let kmFloat = 0;
      let prev: { km: number; at: Date } | null = before ?? null;
      for (const r of inWeek) {
        if (prev && !r.override) {
          const elapsedMs = r.at.getTime() - prev.at.getTime();
          const days = Math.max(elapsedMs / MS_PER_DAY, 1);
          const jump = r.km - prev.km;
          if (elapsedMs > 0 && jump >= 0 && jump <= MAX_KM_PER_DAY * days) {
            const insideMs = r.at.getTime() - Math.max(prev.at.getTime(), from.getTime());
            kmFloat += jump * (insideMs / elapsedMs);
          }
        }
        prev = r;
      }
      const km = Math.round(kmFloat);

      const [rider] = await db
        .select({ name: drivers.fullName })
        .from(assignments)
        .innerJoin(drivers, eq(drivers.id, assignments.driverId))
        .where(
          and(
            eq(assignments.bikeId, bike.id),
            lt(assignments.startedAt, to),
            or(isNull(assignments.endedAt), gte(assignments.endedAt, from)),
          ),
        )
        .orderBy(desc(assignments.startedAt))
        .limit(1);

      return { registration: bike.registration, driverName: rider?.name ?? null, km };
    }),
  );

  const [chargeRows, paymentRows, serviceRows, planRows, balances, stalledBikes] = await Promise.all([
    db
      .select({ amountCents: rentCharges.amountCents, waivedCents: rentCharges.waivedCents })
      .from(rentCharges)
      .where(and(eq(rentCharges.orgId, orgId), gte(rentCharges.periodStart, weekStart), lte(rentCharges.periodStart, weekEnd))),
    db
      .select({ amountCents: payments.amountCents })
      .from(payments)
      .where(
        and(
          eq(payments.orgId, orgId),
          eq(payments.kind, "rent"),
          isNull(payments.voidedAt),
          gte(payments.paidAt, from),
          lt(payments.paidAt, to),
        ),
      ),
    db
      .select({ registration: bikes.registration, label: serviceTypes.label, performedAt: services.performedAt })
      .from(services)
      .innerJoin(bikes, eq(bikes.id, services.bikeId))
      .innerJoin(serviceTypes, eq(serviceTypes.id, services.serviceTypeId))
      .where(and(eq(services.orgId, orgId), gte(services.performedAt, weekStart), lte(services.performedAt, weekEnd)))
      .orderBy(asc(services.performedAt)),
    db
      .select({ registration: bikes.registration, label: serviceTypes.label, plannedFor: plannedServices.plannedFor })
      .from(plannedServices)
      .innerJoin(bikes, eq(bikes.id, plannedServices.bikeId))
      .innerJoin(serviceTypes, eq(serviceTypes.id, plannedServices.serviceTypeId))
      .where(
        and(
          eq(plannedServices.orgId, orgId),
          isNull(plannedServices.doneAt),
          isNull(plannedServices.cancelledAt),
          gte(plannedServices.plannedFor, addDaysToDate(weekEnd, 1)),
          lte(plannedServices.plannedFor, addDaysToDate(weekEnd, 14)),
        ),
      )
      .orderBy(asc(plannedServices.plannedFor)),
    getDriverBalances(orgId),
    getStalledBikes(orgId, now),
  ]);

  const driverRows = await db.query.drivers.findMany({
    where: and(eq(drivers.orgId, orgId), isNull(drivers.deletedAt), isNull(drivers.endedAt)),
  });

  return {
    weekStart,
    weekEnd,
    totalKm: bikeLines.reduce((s, b) => s + b.km, 0),
    collectedCents: paymentRows.reduce((s, p) => s + p.amountCents, 0),
    chargedCents: chargeRows.reduce((s, c) => s + c.amountCents - c.waivedCents, 0),
    bikes: bikeLines,
    owing: driverRows
      .map((d) => ({ name: d.fullName, ...(balances.get(d.id) ?? { balanceCents: 0, daysInArrears: 0 }) }))
      .filter((d) => d.balanceCents > 0)
      .sort((a, b) => b.balanceCents - a.balanceCents),
    servicesDone: serviceRows,
    upcoming: planRows,
    stalled: stalledBikes.map((b) => b.registration),
  };
}
