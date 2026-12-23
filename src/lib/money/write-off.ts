import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { payments, rentCharges } from "@/db/schema";
import { unpaidPerCharge } from "@/lib/money/adjustments";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Waives whatever is still unpaid on a driver's rent charges, oldest paid first,
 * so the balance lands on zero without touching a single payment or charge amount.
 * The owner decides when to use it; nothing calls this automatically.
 * Returns the total cents waived.
 */
export async function writeOffUnpaidRent(tx: Tx, orgId: string, driverId: string, reason: string) {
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
