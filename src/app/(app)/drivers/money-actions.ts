"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, drivers, payments, rentCharges } from "@/db/schema";
import {
  pastPaymentsSchema,
  recordPaymentSchema,
  settleBalanceSchema,
  voidPaymentSchema,
  waiveRentChargeSchema,
} from "@/lib/validation/money";
import { formatInTimeZone } from "date-fns-tz";
import { unpaidPerCharge } from "@/lib/money/adjustments";
import { getCurrentOrg } from "@/lib/queries/org";
import { uploadPaymentProof } from "@/lib/storage";
import type { FormResult } from "@/app/(app)/fleet/actions";

function todaySASTString(): string {
  return formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd");
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Waives whatever is still unpaid on a driver's rent charges, oldest paid first,
 * so the balance lands on zero without touching a single payment or charge amount.
 * The owner decides when to use it; nothing calls this automatically.
 */
async function writeOffUnpaidRent(tx: Tx, orgId: string, driverId: string, reason: string) {
  const [chargeRows, paymentRows] = await Promise.all([
    tx.select().from(rentCharges).where(and(eq(rentCharges.driverId, driverId), eq(rentCharges.orgId, orgId))),
    tx
      .select({ amountCents: payments.amountCents })
      .from(payments)
      .where(
        and(
          eq(payments.driverId, driverId),
          eq(payments.orgId, orgId),
          eq(payments.kind, "rent"),
          isNull(payments.voidedAt),
        ),
      ),
  ]);
  const totalPaid = paymentRows.reduce((s, p) => s + p.amountCents, 0);
  const unpaid = unpaidPerCharge(chargeRows, totalPaid);
  for (const u of unpaid) {
    const charge = chargeRows.find((c) => c.id === u.id)!;
    await tx
      .update(rentCharges)
      .set({
        waivedCents: charge.waivedCents + u.unpaidCents,
        waiveReason: charge.waiveReason ? `${charge.waiveReason}; ${reason}` : reason,
      })
      .where(and(eq(rentCharges.id, u.id), eq(rentCharges.orgId, orgId)));
  }
  return unpaid.reduce((s, u) => s + u.unpaidCents, 0);
}

function centsFromRands(rands: number): number {
  return Math.round(rands * 100);
}

export async function recordPayment(formData: FormData): Promise<FormResult> {
  const parsed = recordPaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const data = parsed.data;
  const org = await getCurrentOrg();

  // Both ids come from the browser — confirm they belong to this org, and
  // that the assignment is this driver's, before anything is written.
  const [driver, assignment] = await Promise.all([
    db.query.drivers.findFirst({
      where: and(eq(drivers.id, data.driverId), eq(drivers.orgId, org.id)),
      columns: { id: true },
    }),
    db.query.assignments.findFirst({
      where: and(
        eq(assignments.id, data.assignmentId),
        eq(assignments.orgId, org.id),
        eq(assignments.driverId, data.driverId),
      ),
      columns: { id: true },
    }),
  ]);
  if (!driver || !assignment) return { ok: false, error: "Driver or assignment not found." };

  const proofFile = formData.get("proof");
  const paymentId = crypto.randomUUID();
  let proofStorageKey: string | null = null;

  if (proofFile instanceof File && proofFile.size > 0) {
    try {
      proofStorageKey = await uploadPaymentProof({ paymentId, file: proofFile, contentType: "image/jpeg" });
    } catch {
      return { ok: false, error: "Proof upload failed. Check your connection and try again." };
    }
  }

  if (data.paidAt > todaySASTString()) {
    return { ok: false, error: "The payment date can't be in the future." };
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(payments).values({
        id: paymentId,
        orgId: org.id,
        driverId: data.driverId,
        assignmentId: data.assignmentId,
        amountCents: centsFromRands(data.amountRands),
        method: data.method,
        kind: data.kind,
        reference: data.reference ?? null,
        paidAt: new Date(`${data.paidAt}T12:00:00Z`),
        proofStorageKey,
      });
      if (data.kind === "rent" && data.shortfall === "writeoff") {
        await writeOffUnpaidRent(tx, org.id, data.driverId, "Agreed with driver: rest written off");
      }
    });
  } catch {
    return { ok: false, error: "Couldn't save the payment. Try again." };
  }

  revalidatePath(`/drivers/${data.driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  return { ok: true };
}

/** Soft-void exception to the append-only rule (§4): only waived_cents/waive_reason ever get touched, never amount_cents. */
export async function waiveRentCharge(
  driverId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = waiveRentChargeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { chargeId, waivedRands, waiveReason } = parsed.data;

  const org = await getCurrentOrg();
  const charge = await db.query.rentCharges.findFirst({
    where: and(eq(rentCharges.id, chargeId), eq(rentCharges.orgId, org.id)),
  });
  if (!charge) return { ok: false, error: "Charge not found." };

  const waivedCents = centsFromRands(waivedRands);
  if (waivedCents > charge.amountCents) {
    return { ok: false, error: "Can't waive more than the charge amount." };
  }

  try {
    await db
      .update(rentCharges)
      .set({ waivedCents, waiveReason })
      .where(and(eq(rentCharges.id, chargeId), eq(rentCharges.orgId, org.id)));
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }

  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  return { ok: true };
}

/** Soft-void exception (§4): only voided_at/void_reason ever get touched, never amount_cents. */
export async function voidPayment(
  driverId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = voidPaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { paymentId, voidReason } = parsed.data;

  const org = await getCurrentOrg();
  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.id, paymentId), eq(payments.orgId, org.id)),
  });
  if (!payment) return { ok: false, error: "Payment not found." };
  if (payment.voidedAt) return { ok: false, error: "This payment is already voided." };

  try {
    await db
      .update(payments)
      .set({ voidedAt: new Date(), voidReason })
      .where(and(eq(payments.id, paymentId), eq(payments.orgId, org.id)));
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }

  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  return { ok: true };
}

/** Catch-up entry: payments that happened earlier and were never recorded, added in one go. */
export async function recordPastPayments(
  driverId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  let rows: unknown;
  try {
    rows = JSON.parse(String(formData.get("rows") ?? "[]"));
  } catch {
    return { ok: false, error: "Couldn't read the payments. Try again." };
  }
  const parsed = pastPaymentsSchema.safeParse({
    driverId,
    assignmentId: formData.get("assignmentId"),
    rows,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the payments." };
  }
  const data = parsed.data;
  const today = todaySASTString();
  if (data.rows.some((r) => r.paidAt > today)) {
    return { ok: false, error: "A payment date can't be in the future." };
  }

  const org = await getCurrentOrg();
  const assignment = await db.query.assignments.findFirst({
    where: and(
      eq(assignments.id, data.assignmentId),
      eq(assignments.orgId, org.id),
      eq(assignments.driverId, driverId),
    ),
    columns: { id: true },
  });
  if (!assignment) return { ok: false, error: "Assignment not found." };

  try {
    await db.insert(payments).values(
      data.rows.map((r) => ({
        orgId: org.id,
        driverId,
        assignmentId: data.assignmentId,
        amountCents: centsFromRands(r.amountRands),
        method: r.method,
        kind: "rent" as const,
        reference: "Recorded later",
        paidAt: new Date(`${r.paidAt}T12:00:00Z`),
      })),
    );
  } catch {
    return { ok: false, error: "Couldn't save the payments. Try again." };
  }

  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  revalidatePath("/");
  return { ok: true };
}

/** "Close the account": waive everything still unpaid, with a reason. For old accounts or agreed write-offs. */
export async function settleDriverBalance(
  driverId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = settleBalanceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "A reason is required." };
  }
  const org = await getCurrentOrg();
  const driver = await db.query.drivers.findFirst({
    where: and(eq(drivers.id, driverId), eq(drivers.orgId, org.id)),
    columns: { id: true },
  });
  if (!driver) return { ok: false, error: "Driver not found." };

  let waived = 0;
  try {
    waived = await db.transaction((tx) => writeOffUnpaidRent(tx, org.id, driverId, parsed.data.reason));
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }
  if (waived === 0) return { ok: false, error: "There's nothing left to write off." };

  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  revalidatePath("/");
  return { ok: true };
}
