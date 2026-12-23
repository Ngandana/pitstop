"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { generateRentCharges } from "@/lib/money/generate-rent-charges";
import { computeNextRentPeriod, daysBetween } from "@/lib/money/rent-period";
import { returnDateWaivers } from "@/lib/money/adjustments";
import { db } from "@/db";
import { assignments, bikes, drivers, handoverPhotos, odometerReadings, payments, rentCharges } from "@/db/schema";
import {
  HANDOVER_PHOTO_ANGLES,
  assignmentFormSchema,
  editAssignmentSchema,
  endAssignmentSchema,
} from "@/lib/validation/assignments";
import { applyAssignmentEdit } from "@/lib/money/edit-assignment";
import { recordAudit } from "@/lib/audit";
import { changeBikeStatus } from "@/lib/bikes/status";
import { getCurrentOrg } from "@/lib/queries/org";
import { uploadHandoverPhoto } from "@/lib/storage";
import type { FormResult } from "@/app/(app)/fleet/actions";

export async function createAssignment(formData: FormData): Promise<FormResult> {
  const parsed = assignmentFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const data = parsed.data;

  const today = formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd");
  if (data.startDate > today) {
    return { ok: false, error: "The handover date can't be in the future." };
  }
  // The rent catch-up covers about a year, so don't accept anything older.
  // (Written as !(<=) so an impossible date, which gives NaN, is rejected too.)
  if (!(daysBetween(data.startDate, today) <= 365)) {
    return { ok: false, error: "The handover date must be within the last 12 months." };
  }
  const isPastHandover = data.startDate < today;

  const photoFiles: Record<string, File> = {};
  for (const angle of HANDOVER_PHOTO_ANGLES) {
    const file = formData.get(`photo_${angle}`);
    if (!(file instanceof File) || file.size === 0) {
      // Recording a past handover: keep whatever photos exist.
      if (isPastHandover) continue;
      return { ok: false, error: `Missing the ${angle} photo.` };
    }
    photoFiles[angle] = file;
  }

  const org = await getCurrentOrg();

  const [bikeTaken, driverTaken, driver, ownBike] = await Promise.all([
    db.query.assignments.findFirst({
      where: and(eq(assignments.bikeId, data.bikeId), isNull(assignments.endedAt)),
    }),
    db.query.assignments.findFirst({
      where: and(eq(assignments.driverId, data.driverId), isNull(assignments.endedAt)),
    }),
    db.query.drivers.findFirst({
      where: and(eq(drivers.id, data.driverId), eq(drivers.orgId, org.id)),
    }),
    db.query.bikes.findFirst({
      where: and(eq(bikes.id, data.bikeId), eq(bikes.orgId, org.id)),
      columns: { id: true },
    }),
  ]);
  if (bikeTaken) return { ok: false, error: "This bike already has an open assignment." };
  if (driverTaken) return { ok: false, error: "This driver already has an open assignment." };
  if (!driver) return { ok: false, error: "Driver not found." };
  if (!ownBike) return { ok: false, error: "Bike not found." };

  // Midday SAST for past dates, so the calendar day is unambiguous.
  const startedAt = isPastHandover ? new Date(`${data.startDate}T10:00:00Z`) : new Date();

  // A backdated handover must not overlap an earlier, already-ended one.
  const overlap = await db.query.assignments.findFirst({
    where: and(
      eq(assignments.orgId, org.id),
      or(eq(assignments.bikeId, data.bikeId), eq(assignments.driverId, data.driverId)),
      gt(assignments.endedAt, startedAt),
    ),
    columns: { id: true },
  });
  if (overlap) {
    return {
      ok: false,
      error: "This bike or driver had another assignment that ended after that date. Check the date.",
    };
  }

  // First period: the calculated part-week, unless the owner agreed something else.
  const weeklyRentCents = Math.round(data.weeklyRentRands * 100);
  const firstPeriod = computeNextRentPeriod({
    startedAt: data.startDate,
    rentDueWeekday: data.rentDueWeekday,
    weeklyRentCents,
    lastChargePeriodEnd: null,
    billingMode: data.billingMode,
  });
  const firstRentCents =
    data.firstRentRands === undefined ? firstPeriod.amountCents : Math.round(data.firstRentRands * 100);
  const depositReceivedCents = Math.round((data.depositReceivedRands ?? 0) * 100);

  const assignmentId = crypto.randomUUID();

  let uploadedKeys: { angle: string; key: string }[];
  try {
    uploadedKeys = await Promise.all(
      HANDOVER_PHOTO_ANGLES.filter((angle) => photoFiles[angle]).map(async (angle) => ({
        angle,
        key: await uploadHandoverPhoto({
          assignmentId,
          phase: "handover",
          angle,
          file: photoFiles[angle],
          contentType: "image/jpeg",
        }),
      })),
    );
  } catch {
    return { ok: false, error: "Photo upload failed. Check your connection and try again." };
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(assignments).values({
        id: assignmentId,
        orgId: org.id,
        bikeId: data.bikeId,
        driverId: data.driverId,
        startedAt,
        weeklyRentCents: Math.round(data.weeklyRentRands * 100),
        depositCents: Math.round(data.depositRands * 100),
        startOdometerKm: data.startOdometerKm,
        rentDueWeekday: data.rentDueWeekday,
        billingMode: data.billingMode,
        agreementType: data.agreementType,
        rtoTotalCents:
          data.agreementType === "rent_to_own" && data.rtoTotalRands !== undefined
            ? Math.round(data.rtoTotalRands * 100)
            : null,
        rtoTermWeeks: data.agreementType === "rent_to_own" ? (data.rtoTermWeeks ?? null) : null,
        notes: data.notes ?? null,
      });

      if (uploadedKeys.length > 0) {
        await tx.insert(handoverPhotos).values(
          uploadedKeys.map(({ angle, key }) => ({
            assignmentId,
            phase: "handover" as const,
            angle: angle as (typeof HANDOVER_PHOTO_ANGLES)[number],
            storageKey: key,
            takenAt: startedAt,
          })),
        );
      }

      // Written here (not left to the daily job) so the agreed amount is what's charged.
      // Whole-weeks billing may not have reached its first pay day yet; the daily job adds it then.
      if (firstPeriod.periodStart <= today) {
        await tx.insert(rentCharges).values({
          orgId: org.id,
          assignmentId,
          driverId: data.driverId,
          periodStart: firstPeriod.periodStart,
          periodEnd: firstPeriod.periodEnd,
          amountCents: firstRentCents,
        });
      }

      if (depositReceivedCents > 0) {
        await tx.insert(payments).values({
          orgId: org.id,
          driverId: data.driverId,
          assignmentId,
          amountCents: depositReceivedCents,
          method: data.depositMethod,
          kind: "deposit",
          reference: "Deposit at handover",
          paidAt: startedAt,
        });
      }

      await tx.insert(odometerReadings).values({
        orgId: org.id,
        bikeId: data.bikeId,
        readingKm: data.startOdometerKm,
        source: "handover",
        recordedAt: startedAt,
      });

      await changeBikeStatus(tx, {
        bikeId: data.bikeId,
        toStatus: "active",
        reason: `Assigned to ${driver.fullName}`,
        changedAt: startedAt,
      });
    });
  } catch {
    return { ok: false, error: "Couldn't save the assignment. Try again." };
  }

  // Create the first (and any past weeks') rent charges now, so the balance
  // is right straight away. If this fails, the daily job catches up.
  try {
    await generateRentCharges(org.id, today);
  } catch (error) {
    console.error("Rent charge catch-up failed:", error);
  }
  revalidatePath("/ledger");

  revalidatePath(`/fleet/${data.bikeId}`);
  revalidatePath("/fleet");
  revalidatePath(`/drivers/${data.driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/");
  redirect(`/fleet/${data.bikeId}`);
}

/** Fix a handover's terms (date, rent, pay day, deposit, billing, agreement). History is kept: stale rent charges are waived and the right ones added. */
export async function editAssignment(
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = editAssignmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form.", fieldErrors };
  }
  const d = parsed.data;
  const org = await getCurrentOrg();

  let outcome:
    | { ok: true; changes: string[]; driverId: string; bikeId: string }
    | { ok: false; error: string };
  try {
    outcome = await db.transaction(async (tx) => {
      const r = await applyAssignmentEdit(tx, org.id, d.assignmentId, {
        startDate: d.startDate,
        weeklyRentCents: Math.round(d.weeklyRentRands * 100),
        depositCents: Math.round(d.depositRands * 100),
        rentDueWeekday: d.rentDueWeekday,
        billingMode: d.billingMode,
        agreementType: d.agreementType,
        rtoTotalCents: d.rtoTotalRands !== undefined ? Math.round(d.rtoTotalRands * 100) : null,
        rtoTermWeeks: d.rtoTermWeeks ?? null,
        notes: d.notes ?? null,
        firstRentCents: d.firstRentRands !== undefined ? Math.round(d.firstRentRands * 100) : null,
      });
      if (r.ok && r.changes.length > 0) {
        await recordAudit(
          { orgId: org.id, action: "assignment.edited", entity: "assignment", entityId: d.assignmentId, driverId: r.driverId, detail: { changes: r.changes } },
          tx,
        );
      }
      return r;
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }
  if (!outcome.ok) return { ok: false, error: outcome.error };

  revalidatePath(`/fleet/${outcome.bikeId}`);
  revalidatePath(`/drivers/${outcome.driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  revalidatePath("/");
  return { ok: true };
}

export async function endAssignment(
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = endAssignmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { assignmentId, endOdometerKm, endReason, endDate } = parsed.data;

  const org = await getCurrentOrg();
  const assignment = await db.query.assignments.findFirst({
    where: and(eq(assignments.id, assignmentId), eq(assignments.orgId, org.id)),
  });
  if (!assignment) {
    return { ok: false, error: "Assignment not found." };
  }
  if (assignment.endedAt) {
    return { ok: false, error: "This assignment has already ended." };
  }
  if (endOdometerKm < assignment.startOdometerKm) {
    return {
      ok: false,
      error: `End odometer can't be lower than the starting reading (${assignment.startOdometerKm} km).`,
    };
  }

  const today = formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd");
  const returnDate = endDate ?? today;
  const startDay = formatInTimeZone(assignment.startedAt, "Africa/Johannesburg", "yyyy-MM-dd");
  if (returnDate > today) return { ok: false, error: "The return date can't be in the future." };
  if (returnDate < startDay) return { ok: false, error: "The return date can't be before the handover date." };
  const endedAt = returnDate === today ? new Date() : new Date(`${returnDate}T10:00:00Z`);

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(assignments)
        .set({ endedAt, endOdometerKm, endReason, updatedAt: endedAt })
        .where(and(eq(assignments.id, assignmentId), eq(assignments.orgId, org.id)));

      // Rent runs to the return date: waive what's beyond it (visible, with a reason).
      const chargeRows = await tx
        .select()
        .from(rentCharges)
        .where(and(eq(rentCharges.assignmentId, assignmentId), eq(rentCharges.orgId, org.id)));
      for (const w of returnDateWaivers(chargeRows, assignment.weeklyRentCents, returnDate)) {
        await tx
          .update(rentCharges)
          .set({ waivedCents: w.newWaivedCents, waiveReason: `Returned ${returnDate}: rent charged to that day` })
          .where(and(eq(rentCharges.id, w.id), eq(rentCharges.orgId, org.id)));
      }

      await tx.insert(odometerReadings).values({
        orgId: assignment.orgId,
        bikeId: assignment.bikeId,
        readingKm: endOdometerKm,
        source: "handover",
        recordedAt: endedAt,
      });

      // A back-dated return must not mark the bike free if it has since been handed to someone else.
      const stillOut = await tx.query.assignments.findFirst({
        where: and(eq(assignments.bikeId, assignment.bikeId), isNull(assignments.endedAt)),
        columns: { id: true },
      });
      if (!stillOut) {
        await changeBikeStatus(tx, {
          bikeId: assignment.bikeId,
          toStatus: "unassigned",
          reason: `Assignment ended: ${endReason}`,
          changedAt: endedAt,
        });
      }
    });
  } catch {
    return { ok: false, error: "Couldn't end the assignment. Try again." };
  }

  revalidatePath(`/fleet/${assignment.bikeId}`);
  revalidatePath("/fleet");
  revalidatePath(`/drivers/${assignment.driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/");
  return { ok: true };
}
