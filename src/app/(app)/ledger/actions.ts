"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/db";
import { bikes, expenses } from "@/db/schema";
import { expenseSchema, voidExpenseSchema } from "@/lib/validation/expenses";
import { getCurrentOrg } from "@/lib/queries/org";
import { recordAudit } from "@/lib/audit";
import type { FormResult } from "@/app/(app)/fleet/actions";

export async function addExpense(_prev: FormResult | null, formData: FormData): Promise<FormResult> {
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form.", fieldErrors };
  }
  const d = parsed.data;
  if (d.incurredOn > formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd")) {
    return { ok: false, error: "The date can't be in the future." };
  }
  const org = await getCurrentOrg();
  if (d.bikeId) {
    const bike = await db.query.bikes.findFirst({ where: and(eq(bikes.id, d.bikeId), eq(bikes.orgId, org.id)), columns: { id: true } });
    if (!bike) return { ok: false, error: "Bike not found." };
  }
  const id = crypto.randomUUID();
  const amountCents = Math.round(d.amountRands * 100);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(expenses).values({
        id, orgId: org.id, bikeId: d.bikeId ?? null, category: d.category, amountCents, incurredOn: d.incurredOn, note: d.note ?? null,
      });
      await recordAudit({ orgId: org.id, action: "expense.added", entity: "expense", entityId: id, detail: { amountCents, category: d.category, bikeId: d.bikeId ?? null } }, tx);
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }
  revalidatePath("/ledger");
  return { ok: true };
}

/** Soft void (never a delete): the expense disappears from the totals but stays on record with the reason. */
export async function voidExpense(_prev: FormResult | null, formData: FormData): Promise<FormResult> {
  const parsed = voidExpenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const org = await getCurrentOrg();
  const existing = await db.query.expenses.findFirst({
    where: and(eq(expenses.id, parsed.data.expenseId), eq(expenses.orgId, org.id)),
  });
  if (!existing) return { ok: false, error: "Expense not found." };
  if (existing.voidedAt) return { ok: false, error: "Already removed." };
  try {
    await db.transaction(async (tx) => {
      await tx.update(expenses).set({ voidedAt: new Date(), voidReason: parsed.data.reason }).where(and(eq(expenses.id, existing.id), eq(expenses.orgId, org.id)));
      await recordAudit({ orgId: org.id, action: "expense.voided", entity: "expense", entityId: existing.id, detail: { amountCents: existing.amountCents, reason: parsed.data.reason } }, tx);
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }
  revalidatePath("/ledger");
  return { ok: true };
}
