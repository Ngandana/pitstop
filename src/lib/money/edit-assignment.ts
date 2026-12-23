import "server-only";
import { and, eq, gt, ne, or } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/db";
import { assignments, rentCharges } from "@/db/schema";
import { formatCents } from "@/lib/format";
import { planChargeChanges } from "@/lib/money/reconcile";
import { daysBetween, idealPeriods, type BillingMode } from "@/lib/money/rent-period";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type AssignmentEdit = {
  /** YYYY-MM-DD (SAST). Only changes the handover day when it differs. */
  startDate?: string;
  weeklyRentCents?: number;
  depositCents?: number;
  rentDueWeekday?: number;
  billingMode?: BillingMode;
  agreementType?: "rental" | "rent_to_own";
  rtoTotalCents?: number | null;
  rtoTermWeeks?: number | null;
  notes?: string | null;
  /** The agreed amount for the first period; null/undefined = use the calculated amount. */
  firstRentCents?: number | null;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Corrects an assignment's terms. Charges are never deleted or rewritten:
 * stale ones are waived in full (with a reason) and the right ones added, so
 * the history shows exactly what happened. Returns a readable list of what changed.
 */
export async function applyAssignmentEdit(
  tx: Tx,
  orgId: string,
  assignmentId: string,
  edit: AssignmentEdit,
): Promise<{ ok: true; changes: string[]; driverId: string; bikeId: string } | { ok: false; error: string }> {
  const a = await tx.query.assignments.findFirst({
    where: and(eq(assignments.id, assignmentId), eq(assignments.orgId, orgId)),
  });
  if (!a) return { ok: false, error: "Handover not found." };

  const today = formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd");
  const oldStart = formatInTimeZone(a.startedAt, "Africa/Johannesburg", "yyyy-MM-dd");
  const open = a.endedAt === null;
  const changes: string[] = [];
  const set: Partial<typeof assignments.$inferInsert> = {};

  let newStartedAt: Date | null = null;
  if (edit.startDate && edit.startDate !== oldStart) {
    if (edit.startDate > today) return { ok: false, error: "The handover date can't be in the future." };
    if (!(daysBetween(edit.startDate, today) <= 365)) return { ok: false, error: "The handover date must be within the last 12 months." };
    if (a.endedAt && edit.startDate > formatInTimeZone(a.endedAt, "Africa/Johannesburg", "yyyy-MM-dd")) {
      return { ok: false, error: "The handover date can't be after the return date." };
    }
    newStartedAt = new Date(`${edit.startDate}T08:00:00Z`);
    const clash = await tx.query.assignments.findFirst({
      where: and(
        eq(assignments.orgId, orgId),
        ne(assignments.id, a.id),
        or(eq(assignments.bikeId, a.bikeId), eq(assignments.driverId, a.driverId)),
        gt(assignments.endedAt, newStartedAt),
      ),
      columns: { id: true },
    });
    // A one-day overlap with the previous driver's return is normal (same-day swap); only block real overlaps.
    if (clash?.id) {
      const other = await tx.query.assignments.findFirst({ where: eq(assignments.id, clash.id) });
      const otherEnd = other?.endedAt ? formatInTimeZone(other.endedAt, "Africa/Johannesburg", "yyyy-MM-dd") : null;
      if (otherEnd && daysBetween(edit.startDate, otherEnd) > 1) {
        return { ok: false, error: "That date overlaps another handover of this bike or driver." };
      }
    }
    set.startedAt = newStartedAt;
    changes.push(`start date ${oldStart} to ${edit.startDate}`);
  }
  const startDay = newStartedAt ? edit.startDate! : oldStart;

  if (edit.weeklyRentCents !== undefined && edit.weeklyRentCents !== a.weeklyRentCents) {
    set.weeklyRentCents = edit.weeklyRentCents;
    changes.push(`weekly rent ${formatCents(a.weeklyRentCents)} to ${formatCents(edit.weeklyRentCents)}`);
  }
  if (edit.depositCents !== undefined && edit.depositCents !== a.depositCents) {
    set.depositCents = edit.depositCents;
    changes.push(`deposit agreed ${formatCents(a.depositCents)} to ${formatCents(edit.depositCents)}`);
  }
  if (edit.rentDueWeekday !== undefined && edit.rentDueWeekday !== a.rentDueWeekday) {
    set.rentDueWeekday = edit.rentDueWeekday;
    changes.push(`pay day ${DAYS[a.rentDueWeekday]} to ${DAYS[edit.rentDueWeekday]}`);
  }
  if (edit.billingMode && edit.billingMode !== a.billingMode) {
    set.billingMode = edit.billingMode;
    changes.push(`billing ${a.billingMode === "prorata" ? "pro rata" : "whole weeks"} to ${edit.billingMode === "prorata" ? "pro rata" : "whole weeks"}`);
  }
  if (edit.agreementType && edit.agreementType !== a.agreementType) {
    set.agreementType = edit.agreementType;
    changes.push(`agreement ${a.agreementType === "rental" ? "rental" : "rent-to-own"} to ${edit.agreementType === "rental" ? "rental" : "rent-to-own"}`);
  }
  const rental = (edit.agreementType ?? a.agreementType) === "rental";
  if (rental && (a.rtoTotalCents !== null || a.rtoTermWeeks !== null)) {
    set.rtoTotalCents = null;
    set.rtoTermWeeks = null;
  } else {
    if (edit.rtoTotalCents !== undefined && edit.rtoTotalCents !== a.rtoTotalCents) {
      set.rtoTotalCents = edit.rtoTotalCents;
      changes.push(`price ${a.rtoTotalCents === null ? "none" : formatCents(a.rtoTotalCents)} to ${edit.rtoTotalCents === null ? "none" : formatCents(edit.rtoTotalCents)}`);
    }
    if (edit.rtoTermWeeks !== undefined && edit.rtoTermWeeks !== a.rtoTermWeeks) {
      set.rtoTermWeeks = edit.rtoTermWeeks;
      changes.push(`term ${a.rtoTermWeeks ?? "none"} to ${edit.rtoTermWeeks ?? "none"} weeks`);
    }
  }
  if (edit.notes !== undefined && (edit.notes ?? null) !== (a.notes ?? null)) {
    set.notes = edit.notes ?? null;
    changes.push("notes");
  }

  const rentTermsChanged =
    set.startedAt !== undefined ||
    set.weeklyRentCents !== undefined ||
    set.rentDueWeekday !== undefined ||
    set.billingMode !== undefined ||
    (edit.firstRentCents !== undefined && edit.firstRentCents !== null);

  if (Object.keys(set).length > 0) {
    await tx.update(assignments).set({ ...set, updatedAt: new Date() }).where(and(eq(assignments.id, a.id), eq(assignments.orgId, orgId)));
  }

  if (open && rentTermsChanged) {
    const existing = await tx
      .select()
      .from(rentCharges)
      .where(and(eq(rentCharges.assignmentId, a.id), eq(rentCharges.orgId, orgId)));
    const ideal = idealPeriods({
      startedAt: startDay,
      rentDueWeekday: set.rentDueWeekday ?? a.rentDueWeekday,
      weeklyRentCents: set.weeklyRentCents ?? a.weeklyRentCents,
      billingMode: (set.billingMode ?? a.billingMode) as BillingMode,
      asOf: today,
      firstOverrideCents: edit.firstRentCents ?? null,
    });
    const plan = planChargeChanges(existing, ideal);
    for (const w of plan.waive) {
      await tx
        .update(rentCharges)
        .set({ waivedCents: w.newWaivedCents, waiveReason: "Handover edited: this period no longer applies" })
        .where(and(eq(rentCharges.id, w.id), eq(rentCharges.orgId, orgId)));
    }
    if (plan.insert.length > 0) {
      await tx.insert(rentCharges).values(
        plan.insert.map((p) => ({
          orgId,
          assignmentId: a.id,
          driverId: a.driverId,
          periodStart: p.periodStart,
          periodEnd: p.periodEnd,
          amountCents: p.amountCents,
        })),
      );
    }
    if (plan.waive.length > 0 || plan.insert.length > 0) {
      changes.push(`rent charges: ${plan.waive.length} replaced, ${plan.insert.length} added`);
    }
  }

  return { ok: true, changes, driverId: a.driverId, bikeId: a.bikeId };
}
