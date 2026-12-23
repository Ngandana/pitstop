"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { odometerReadings, plannedServices, serviceSchedules, services } from "@/db/schema";
import { logServiceSchema, planServiceSchema, updateServiceScheduleSchema } from "@/lib/validation/servicing";
import { validateOdometerReading } from "@/lib/telematics/validate-odometer";
import { getCurrentOrg } from "@/lib/queries/org";
import { findBikeInOrg } from "@/lib/queries/ownership";
import type { FormResult } from "./actions";

function centsFromRands(rands: number | null | undefined): number | null {
  if (rands === null || rands === undefined) return null;
  return Math.round(rands * 100);
}

function todaySAST(): string {
  // Africa/Johannesburg has no DST — a fixed +2h offset is always correct.
  const sast = new Date(Date.now() + 2 * 60 * 60 * 1000);
  return sast.toISOString().slice(0, 10);
}

/**
 * A completed-service record only — no quote or approval workflow (§4).
 * Inserts the append-only `services` fact, moves the matching
 * service_schedule's baseline forward, and — only when logged for
 * today — records a corroborating odometer_readings row (source
 * 'service'). A backdated entry skips that last step: inserting an old
 * reading after newer ones exist would look like the odometer went
 * backwards, which is exactly what the validation rule exists to catch.
 */
export async function logService(
  bikeId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = logServiceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const data = parsed.data;
  const override = formData.get("override") === "on";

  // One workshop visit often covers several items (oil + brakes): every ticked item gets logged together.
  const typeIds = [...new Set(formData.getAll("serviceTypeId").map(String))];
  if (typeIds.length === 0) return { ok: false, error: "Tick at least one service that was done." };

  const org = await getCurrentOrg();
  if (!(await findBikeInOrg(org.id, bikeId))) return { ok: false, error: "Bike not found." };
  const schedules = await db.query.serviceSchedules.findMany({
    where: and(eq(serviceSchedules.bikeId, bikeId), inArray(serviceSchedules.serviceTypeId, typeIds)),
  });
  if (schedules.length !== typeIds.length) {
    return { ok: false, error: "No schedule found for one of these service types on this bike." };
  }

  const isToday = data.performedAt === todaySAST();

  if (isToday) {
    const [latest] = await db
      .select({ km: odometerReadings.readingKm })
      .from(odometerReadings)
      .where(eq(odometerReadings.bikeId, bikeId))
      .orderBy(desc(odometerReadings.recordedAt))
      .limit(1);

    const validation = validateOdometerReading({
      previousKm: latest?.km ?? null,
      newKm: data.odometerKm,
      override,
    });
    if (!validation.valid) {
      return {
        ok: false,
        error: `${validation.reason} Tick "I'm sure this is correct" to log it anyway.`,
      };
    }
  }

  try {
    await db.transaction(async (tx) => {
      // The visit's total cost goes on the first item only, so it is counted once in the Ledger.
      for (const [i, schedule] of schedules.entries()) {
        await tx.insert(services).values({
          orgId: org.id,
          bikeId,
          serviceTypeId: schedule.serviceTypeId,
          odometerKm: data.odometerKm,
          performedAt: data.performedAt,
          costCents: i === 0 ? centsFromRands(data.costRands) : null,
          workshopName: data.workshopName ?? null,
          notes: i === 0 ? (data.notes ?? null) : data.notes ? `${data.notes} (same visit)` : "Same visit",
        });

        await tx
          .update(serviceSchedules)
          .set({
            lastServiceKm: data.odometerKm,
            lastServiceAt: data.performedAt,
            lastServiceEstimated: false, // a real, logged service replaces any guess
            updatedAt: new Date(),
          })
          .where(eq(serviceSchedules.id, schedule.id));

        // Doing the service settles any plan for it.
        await tx
          .update(plannedServices)
          .set({ doneAt: new Date() })
          .where(
            and(
              eq(plannedServices.orgId, org.id),
              eq(plannedServices.bikeId, bikeId),
              eq(plannedServices.serviceTypeId, schedule.serviceTypeId),
              isNull(plannedServices.doneAt),
              isNull(plannedServices.cancelledAt),
            ),
          );
      }

      if (isToday) {
        await tx.insert(odometerReadings).values({
          orgId: org.id,
          bikeId,
          readingKm: data.odometerKm,
          source: "service",
          overrideFlag: override,
        });
      }
    });
  } catch {
    return { ok: false, error: "Couldn't log the service. Try again." };
  }

  revalidatePath(`/fleet/${bikeId}`);
  revalidatePath("/fleet");
  revalidatePath("/");
  return { ok: true };
}

/** §5: "Let me edit any of them per bike." Per-bike override of a service type's interval. */
export async function updateServiceSchedule(
  scheduleId: string,
  bikeId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  // An unchecked checkbox sends no key at all, so translate presence into a real boolean first.
  const parsed = updateServiceScheduleSchema.safeParse({
    ...Object.fromEntries(formData),
    lastServiceEstimated: formData.has("lastServiceEstimated"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the values." };
  }

  const org = await getCurrentOrg();
  if (!(await findBikeInOrg(org.id, bikeId))) return { ok: false, error: "Bike not found." };

  if (parsed.data.lastServiceAt > todaySAST()) {
    return { ok: false, error: "The last service date can't be in the future." };
  }

  try {
    await db
      .update(serviceSchedules)
      .set({
        intervalKm: parsed.data.intervalKm,
        maxIntervalDays: parsed.data.maxIntervalDays,
        lastServiceAt: parsed.data.lastServiceAt,
        lastServiceKm: parsed.data.lastServiceKm,
        lastServiceEstimated: parsed.data.lastServiceEstimated,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(serviceSchedules.id, scheduleId),
          eq(serviceSchedules.bikeId, bikeId),
          eq(serviceSchedules.orgId, org.id),
        ),
      );
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }

  revalidatePath(`/fleet/${bikeId}`);
  revalidatePath("/fleet");
  revalidatePath("/");
  return { ok: true };
}

/** "I'll do the oil change on the 30th": a dated plan that shows on Today and sends a reminder. */
export async function planService(
  bikeId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = planServiceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  if (parsed.data.plannedFor < todaySAST()) {
    return { ok: false, error: "Choose today or a day in the future.", fieldErrors: { plannedFor: "Not in the past" } };
  }

  const org = await getCurrentOrg();
  if (!(await findBikeInOrg(org.id, bikeId))) return { ok: false, error: "Bike not found." };
  const schedule = await db.query.serviceSchedules.findFirst({
    where: and(eq(serviceSchedules.bikeId, bikeId), eq(serviceSchedules.serviceTypeId, parsed.data.serviceTypeId)),
    columns: { id: true },
  });
  if (!schedule) return { ok: false, error: "This bike has no schedule for that service." };

  try {
    await db.insert(plannedServices).values({
      orgId: org.id,
      bikeId,
      serviceTypeId: parsed.data.serviceTypeId,
      plannedFor: parsed.data.plannedFor,
      note: parsed.data.note ?? null,
    });
  } catch {
    return { ok: false, error: "Couldn't save the plan. Try again." };
  }

  revalidatePath(`/fleet/${bikeId}`);
  revalidatePath("/");
  return { ok: true };
}

export async function cancelPlannedService(bikeId: string, formData: FormData): Promise<void> {
  const plannedId = String(formData.get("plannedId") ?? "");
  const org = await getCurrentOrg();
  await db
    .update(plannedServices)
    .set({ cancelledAt: new Date() })
    .where(
      and(
        eq(plannedServices.id, plannedId),
        eq(plannedServices.bikeId, bikeId),
        eq(plannedServices.orgId, org.id),
        isNull(plannedServices.doneAt),
      ),
    );
  revalidatePath(`/fleet/${bikeId}`);
  revalidatePath("/");
}
