"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments, drivers } from "@/db/schema";
import { getCurrentOrg } from "@/lib/queries/org";
import { getDriverMoneySummary } from "@/lib/queries/money";
import { writeOffUnpaidRent } from "@/lib/money/write-off";
import { recordAudit } from "@/lib/audit";
import { formatCents } from "@/lib/format";
import type { FormResult } from "@/app/(app)/fleet/actions";

const closeSchema = z.object({
  kind: z.enum(["closed", "written_off"]),
  note: z.string().trim().min(1, "Add a short note, e.g. why the account is being closed.").max(500),
});

/**
 * Closes a driver's account: they drop out of Today, the weekly report and the
 * live driver list, but every charge, payment and note stays on record.
 * "closed" needs nothing owing; "written_off" waives whatever is unpaid first.
 */
export async function closeDriverAccount(
  driverId: string,
  _prev: FormResult | null,
  formData: FormData,
): Promise<FormResult> {
  const parsed = closeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { kind, note } = parsed.data;

  const org = await getCurrentOrg();
  const driver = await db.query.drivers.findFirst({
    where: and(eq(drivers.id, driverId), eq(drivers.orgId, org.id)),
    columns: { id: true, endedAt: true },
  });
  if (!driver) return { ok: false, error: "Driver not found." };
  if (driver.endedAt) return { ok: false, error: "This account is already closed." };

  const open = await db.query.assignments.findFirst({
    where: and(eq(assignments.driverId, driverId), eq(assignments.orgId, org.id), isNull(assignments.endedAt)),
    columns: { id: true },
  });
  if (open) return { ok: false, error: "They still have a bike. End the handover first, then close the account." };

  const money = await getDriverMoneySummary(driverId);
  if (kind === "closed" && money.balanceCents > 0) {
    return {
      ok: false,
      error: `They still owe ${formatCents(money.balanceCents)}. Record the payment, or choose "Write off the rest".`,
    };
  }

  try {
    await db.transaction(async (tx) => {
      let waived = 0;
      if (kind === "written_off") {
        waived = await writeOffUnpaidRent(tx, org.id, driverId, `Account written off: ${note}`);
      }
      await tx
        .update(drivers)
        .set({ endedAt: new Date(), closedKind: kind, closedNote: note, updatedAt: new Date() })
        .where(and(eq(drivers.id, driverId), eq(drivers.orgId, org.id)));
      await recordAudit(
        { orgId: org.id, action: `account.${kind}`, entity: "driver", entityId: driverId, driverId, detail: { note, waivedCents: waived } },
        tx,
      );
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }

  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/ledger");
  revalidatePath("/");
  return { ok: true };
}

/** Brings a closed account back to the live list (e.g. a driver returns). Waived amounts stay waived. */
export async function reopenDriverAccount(driverId: string): Promise<FormResult> {
  const org = await getCurrentOrg();
  const driver = await db.query.drivers.findFirst({
    where: and(eq(drivers.id, driverId), eq(drivers.orgId, org.id)),
    columns: { id: true, endedAt: true },
  });
  if (!driver) return { ok: false, error: "Driver not found." };
  if (!driver.endedAt) return { ok: true };

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(drivers)
        .set({ endedAt: null, closedKind: null, closedNote: null, updatedAt: new Date() })
        .where(and(eq(drivers.id, driverId), eq(drivers.orgId, org.id)));
      await recordAudit({ orgId: org.id, action: "account.reopened", entity: "driver", entityId: driverId, driverId }, tx);
    });
  } catch {
    return { ok: false, error: "Couldn't save. Try again." };
  }
  revalidatePath(`/drivers/${driverId}`);
  revalidatePath("/drivers");
  revalidatePath("/");
  return { ok: true };
}
