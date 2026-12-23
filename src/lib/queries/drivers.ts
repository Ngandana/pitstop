import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, drivers } from "@/db/schema";
import { getDriverBalances } from "@/lib/queries/money";
import { getDriverPhotoUrls } from "@/lib/storage";

export type DriverListRow = {
  id: string;
  fullName: string;
  phoneE164: string;
  licenceExpiresOn: string | null;
  bikeRegistration: string | null;
  balanceCents: number;
  daysInArrears: number;
  weeksBehind: number;
  photoUrl: string | null;
  /** "closed" | "written_off" once the account has been closed; null for a live driver. */
  closedKind: string | null;
};

export async function listDrivers(orgId: string): Promise<DriverListRow[]> {
  const [driverRows, balances, openRows] = await Promise.all([
    db.query.drivers.findMany({
      where: and(eq(drivers.orgId, orgId), isNull(drivers.deletedAt)),
      orderBy: (fields, { asc }) => [asc(fields.fullName)],
    }),
    getDriverBalances(orgId),
    db
      .select({ driverId: assignments.driverId, registration: bikes.registration })
      .from(assignments)
      .innerJoin(bikes, eq(bikes.id, assignments.bikeId))
      .where(and(eq(assignments.orgId, orgId), isNull(assignments.endedAt))),
  ]);
  const bikeByDriver = new Map(openRows.map((r) => [r.driverId, r.registration]));
  const photoUrls = await getDriverPhotoUrls(driverRows.flatMap((d) => (d.photoStorageKey ? [d.photoStorageKey] : [])));

  return driverRows.map((driver) => {
    const balance = balances.get(driver.id);
    return {
      id: driver.id,
      fullName: driver.fullName,
      phoneE164: driver.phoneE164,
      licenceExpiresOn: driver.licenceExpiresOn,
      bikeRegistration: bikeByDriver.get(driver.id) ?? null,
      balanceCents: balance?.balanceCents ?? 0,
      daysInArrears: balance?.daysInArrears ?? 0,
      weeksBehind: balance?.weeksBehind ?? 0,
      photoUrl: driver.photoStorageKey ? (photoUrls.get(driver.photoStorageKey) ?? null) : null,
      closedKind: driver.closedKind,
    };
  });
}

export async function getDriverDetail(orgId: string, driverId: string) {
  const driver = await db.query.drivers.findFirst({
    where: and(eq(drivers.id, driverId), eq(drivers.orgId, orgId)),
  });
  if (!driver) return null;

  const assignmentRows = await db
    .select({
      id: assignments.id,
      bikeId: assignments.bikeId,
      bikeRegistration: bikes.registration,
      startedAt: assignments.startedAt,
      endedAt: assignments.endedAt,
      endReason: assignments.endReason,
      weeklyRentCents: assignments.weeklyRentCents,
      depositCents: assignments.depositCents,
      startOdometerKm: assignments.startOdometerKm,
      endOdometerKm: assignments.endOdometerKm,
      rentDueWeekday: assignments.rentDueWeekday,
      billingMode: assignments.billingMode,
      agreementType: assignments.agreementType,
      rtoTotalCents: assignments.rtoTotalCents,
      rtoTermWeeks: assignments.rtoTermWeeks,
      notes: assignments.notes,
    })
    .from(assignments)
    .innerJoin(bikes, eq(bikes.id, assignments.bikeId))
    .where(eq(assignments.driverId, driverId))
    .orderBy(desc(assignments.startedAt));

  const openAssignment = assignmentRows.find((a) => a.endedAt === null) ?? null;

  return { driver, openAssignment, assignments: assignmentRows };
}
