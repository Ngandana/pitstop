import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { bikes, odometerReadings, serviceSchedules, serviceTypes } from "@/db/schema";
import {
  calculateServiceProgress,
  describeRemaining,
  kmToNextService,
  serviceRemaining,
  serviceStatusFromProgress,
  type RemainingLimit,
  type ServiceStatus,
} from "@/lib/servicing/due-calc";

export type ServiceScheduleStatus = {
  scheduleId: string;
  bikeId: string;
  registration: string;
  serviceTypeId: string;
  label: string;
  intervalKm: number;
  maxIntervalDays: number;
  lastServiceKm: number;
  lastServiceAt: string;
  lastServiceEstimated: boolean;
  currentKm: number | null;
  progress: number;
  status: ServiceStatus;
  kmRemaining: number | null;
  /** Days left until the time limit; negative once past it. */
  daysRemaining: number;
  /** Which rule (km or days) is driving the status. */
  limit: RemainingLimit;
  /** The driving rule's own figure, e.g. "310 km left" or "34 days over". */
  remainingText: string | null;
};

async function latestOdometerKm(bikeId: string): Promise<number | null> {
  const [latest] = await db
    .select({ km: odometerReadings.readingKm })
    .from(odometerReadings)
    .where(eq(odometerReadings.bikeId, bikeId))
    .orderBy(desc(odometerReadings.recordedAt))
    .limit(1);
  return latest?.km ?? null;
}

function toStatus(
  schedule: {
    id: string;
    bikeId: string;
    serviceTypeId: string;
    intervalKm: number;
    maxIntervalDays: number;
    lastServiceKm: number;
    lastServiceAt: string;
    lastServiceEstimated: boolean;
  },
  registration: string,
  label: string,
  currentKm: number | null,
  now: Date,
): ServiceScheduleStatus {
  const lastServiceAt = new Date(`${schedule.lastServiceAt}T00:00:00Z`);
  const progress = calculateServiceProgress({
    currentKm,
    lastServiceKm: schedule.lastServiceKm,
    intervalKm: schedule.intervalKm,
    lastServiceAt,
    maxIntervalDays: schedule.maxIntervalDays,
    asOf: now,
  });

  const remaining = serviceRemaining({
    currentKm,
    lastServiceKm: schedule.lastServiceKm,
    intervalKm: schedule.intervalKm,
    lastServiceAt,
    maxIntervalDays: schedule.maxIntervalDays,
    asOf: now,
  });

  return {
    scheduleId: schedule.id,
    bikeId: schedule.bikeId,
    registration,
    serviceTypeId: schedule.serviceTypeId,
    label,
    intervalKm: schedule.intervalKm,
    maxIntervalDays: schedule.maxIntervalDays,
    lastServiceKm: schedule.lastServiceKm,
    lastServiceAt: schedule.lastServiceAt,
    lastServiceEstimated: schedule.lastServiceEstimated,
    currentKm,
    progress,
    status: serviceStatusFromProgress(progress),
    kmRemaining: kmToNextService({
      currentKm,
      lastServiceKm: schedule.lastServiceKm,
      intervalKm: schedule.intervalKm,
    }),
    daysRemaining: remaining.daysRemaining,
    limit: remaining.limit,
    remainingText: describeRemaining(remaining),
  };
}

/** Latest odometer reading per bike for a whole org, in one query. */
export async function latestOdometerByBike(orgId: string): Promise<Map<string, number>> {
  const rows = await db
    .selectDistinctOn([odometerReadings.bikeId], {
      bikeId: odometerReadings.bikeId,
      km: odometerReadings.readingKm,
    })
    .from(odometerReadings)
    .where(eq(odometerReadings.orgId, orgId))
    .orderBy(odometerReadings.bikeId, desc(odometerReadings.recordedAt));
  return new Map(rows.map((r) => [r.bikeId, r.km]));
}

/** Every active schedule for the org's live bikes, grouped by bike and sorted most-urgent first. Three queries total. */
export async function getServiceStatusesForOrg(orgId: string): Promise<Map<string, ServiceScheduleStatus[]>> {
  const [schedules, latestKm] = await Promise.all([
    db
      .select({
        id: serviceSchedules.id,
        bikeId: serviceSchedules.bikeId,
        registration: bikes.registration,
        serviceTypeId: serviceSchedules.serviceTypeId,
        intervalKm: serviceSchedules.intervalKm,
        maxIntervalDays: serviceSchedules.maxIntervalDays,
        lastServiceKm: serviceSchedules.lastServiceKm,
        lastServiceAt: serviceSchedules.lastServiceAt,
        lastServiceEstimated: serviceSchedules.lastServiceEstimated,
        label: serviceTypes.label,
      })
      .from(serviceSchedules)
      .innerJoin(serviceTypes, eq(serviceTypes.id, serviceSchedules.serviceTypeId))
      .innerJoin(bikes, eq(bikes.id, serviceSchedules.bikeId))
      .where(and(eq(bikes.orgId, orgId), isNull(bikes.deletedAt), eq(serviceSchedules.active, true))),
    latestOdometerByBike(orgId),
  ]);

  const now = new Date();
  const byBike = new Map<string, ServiceScheduleStatus[]>();
  for (const s of schedules) {
    const status = toStatus(s, s.registration, s.label, latestKm.get(s.bikeId) ?? null, now);
    const list = byBike.get(s.bikeId) ?? [];
    list.push(status);
    byBike.set(s.bikeId, list);
  }
  for (const list of byBike.values()) list.sort((a, b) => b.progress - a.progress);
  return byBike;
}

export async function getServiceStatusesForBike(bikeId: string): Promise<ServiceScheduleStatus[]> {
  const bike = await db.query.bikes.findFirst({ where: eq(bikes.id, bikeId) });
  if (!bike) return [];

  const schedules = await db
    .select({
      id: serviceSchedules.id,
      bikeId: serviceSchedules.bikeId,
      serviceTypeId: serviceSchedules.serviceTypeId,
      intervalKm: serviceSchedules.intervalKm,
      maxIntervalDays: serviceSchedules.maxIntervalDays,
      lastServiceKm: serviceSchedules.lastServiceKm,
      lastServiceAt: serviceSchedules.lastServiceAt,
      lastServiceEstimated: serviceSchedules.lastServiceEstimated,
      label: serviceTypes.label,
    })
    .from(serviceSchedules)
    .innerJoin(serviceTypes, eq(serviceTypes.id, serviceSchedules.serviceTypeId))
    .where(and(eq(serviceSchedules.bikeId, bikeId), eq(serviceSchedules.active, true)));

  const currentKm = await latestOdometerKm(bikeId);
  const now = new Date();

  return schedules
    .map((s) => toStatus(s, bike.registration, s.label, currentKm, now))
    .sort((a, b) => b.progress - a.progress);
}

/** The single most urgent (highest-progress) active schedule per bike — for the fleet list's "next service" column. */
export async function getMostUrgentServiceStatusPerBike(
  orgId: string,
): Promise<Map<string, ServiceScheduleStatus>> {
  const all = await getServiceStatusesForOrg(orgId);
  const result = new Map<string, ServiceScheduleStatus>();
  for (const [bikeId, list] of all) if (list[0]) result.set(bikeId, list[0]);
  return result;
}

/** Every schedule at warning-or-worse, across the whole org — for Today's cards and the reminders. */
export async function getDueServicesForOrg(orgId: string): Promise<ServiceScheduleStatus[]> {
  const all = await getServiceStatusesForOrg(orgId);
  const results: ServiceScheduleStatus[] = [];
  for (const list of all.values()) for (const s of list) if (s.status !== "ok") results.push(s);
  return results.sort((a, b) => b.progress - a.progress);
}
