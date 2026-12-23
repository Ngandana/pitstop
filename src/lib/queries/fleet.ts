import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  bikeStatusHistory,
  bikes,
  drivers,
  odometerReadings,
  plannedServices,
  serviceTypes,
  services,
  telematicsSyncLog,
} from "@/db/schema";
import type { TodayBike } from "@/lib/queries/today";
import { getMostUrgentServiceStatusPerBike, getServiceStatusesForBike } from "@/lib/queries/servicing";

/** Bike list for /fleet — same shape as the Today screen's fleet cards. */
export async function listBikes(orgId: string): Promise<TodayBike[]> {
  const bikeRows = await db.query.bikes.findMany({
    where: and(eq(bikes.orgId, orgId), isNull(bikes.deletedAt)),
    orderBy: (fields, { asc }) => [asc(fields.registration)],
  });

  // Three bulk queries instead of two per bike.
  const [nextServiceByBike, openRows, latestRows] = await Promise.all([
    getMostUrgentServiceStatusPerBike(orgId),
    db
      .select({ bikeId: assignments.bikeId, driverName: drivers.fullName })
      .from(assignments)
      .innerJoin(drivers, eq(drivers.id, assignments.driverId))
      .where(and(eq(assignments.orgId, orgId), isNull(assignments.endedAt))),
    db
      .selectDistinctOn([odometerReadings.bikeId], {
        bikeId: odometerReadings.bikeId,
        km: odometerReadings.readingKm,
        at: odometerReadings.recordedAt,
      })
      .from(odometerReadings)
      .where(eq(odometerReadings.orgId, orgId))
      .orderBy(odometerReadings.bikeId, desc(odometerReadings.recordedAt)),
  ]);
  const driverByBike = new Map(openRows.map((r) => [r.bikeId, r.driverName]));
  const latestByBike = new Map(latestRows.map((r) => [r.bikeId, r]));

  return bikeRows.map((bike) => {
      const openAssignment = { driverName: driverByBike.get(bike.id) };
      const latest = latestByBike.get(bike.id);

      const nextService = nextServiceByBike.get(bike.id);

      return {
        id: bike.id,
        registration: bike.registration,
        make: bike.make,
        model: bike.model,
        status: bike.status,
        driverName: openAssignment?.driverName ?? null,
        latestOdometerKm: latest?.km ?? null,
        latestOdometerAt: latest?.at ?? null,
        nextService: nextService
          ? { label: nextService.label, status: nextService.status, kmRemaining: nextService.kmRemaining, remainingText: nextService.remainingText }
          : null,
      };
  });
}

export async function getBikeDetail(orgId: string, bikeId: string) {
  const bike = await db.query.bikes.findFirst({
    where: and(eq(bikes.id, bikeId), eq(bikes.orgId, orgId)),
  });
  if (!bike) return null;

  const [assignmentRows, statusHistory, recentReadings, schedules, lastSyncAttempt, serviceHistory, openPlans] =
    await Promise.all([
    db
      .select({
        id: assignments.id,
        driverId: assignments.driverId,
        driverName: drivers.fullName,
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
      .innerJoin(drivers, eq(drivers.id, assignments.driverId))
      .where(eq(assignments.bikeId, bikeId))
      .orderBy(desc(assignments.startedAt)),
    db
      .select()
      .from(bikeStatusHistory)
      .where(eq(bikeStatusHistory.bikeId, bikeId))
      .orderBy(desc(bikeStatusHistory.changedAt)),
    db
      .select()
      .from(odometerReadings)
      .where(eq(odometerReadings.bikeId, bikeId))
      .orderBy(desc(odometerReadings.recordedAt))
      .limit(90), // enough history for the mileage chart; the list view only shows the first 10
    getServiceStatusesForBike(bikeId),
    db
      .select()
      .from(telematicsSyncLog)
      .where(eq(telematicsSyncLog.bikeId, bikeId))
      .orderBy(desc(telematicsSyncLog.attemptedAt))
      .limit(1),
    db
      .select({
        id: services.id,
        label: serviceTypes.label,
        odometerKm: services.odometerKm,
        performedAt: services.performedAt,
        costCents: services.costCents,
        workshopName: services.workshopName,
        notes: services.notes,
      })
      .from(services)
      .innerJoin(serviceTypes, eq(serviceTypes.id, services.serviceTypeId))
      .where(eq(services.bikeId, bikeId))
      .orderBy(desc(services.performedAt))
      .limit(20),
    db
      .select({
        id: plannedServices.id,
        label: serviceTypes.label,
        plannedFor: plannedServices.plannedFor,
        note: plannedServices.note,
      })
      .from(plannedServices)
      .innerJoin(serviceTypes, eq(serviceTypes.id, plannedServices.serviceTypeId))
      .where(
        and(eq(plannedServices.bikeId, bikeId), isNull(plannedServices.doneAt), isNull(plannedServices.cancelledAt)),
      )
      .orderBy(plannedServices.plannedFor),
  ]);

  const openAssignment = assignmentRows.find((a) => a.endedAt === null) ?? null;
  const latestOdometer = recentReadings[0] ?? null;

  return {
    bike,
    openAssignment,
    assignments: assignmentRows,
    statusHistory,
    recentReadings,
    schedules,
    serviceHistory,
    plannedServices: openPlans,
    latestOdometerKm: latestOdometer?.readingKm ?? null,
    lastSyncAttempt: lastSyncAttempt[0] ?? null,
  };
}
