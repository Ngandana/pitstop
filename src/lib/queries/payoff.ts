import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { calculatePayoff, type Payoff } from "@/lib/money/payoff";

/** Payoff for a rent-to-own assignment: instalments paid so far against the agreed price. Null for a plain rental. */
export async function getRentToOwnPayoff(
  orgId: string,
  a: {
    id: string;
    agreementType: string;
    rtoTotalCents: number | null;
    rtoTermWeeks: number | null;
    weeklyRentCents: number;
    startedAt: Date;
  },
): Promise<Payoff | null> {
  if (a.agreementType !== "rent_to_own" || !a.rtoTotalCents) return null;
  const rows = await db
    .select({ amountCents: payments.amountCents })
    .from(payments)
    .where(
      and(eq(payments.orgId, orgId), eq(payments.assignmentId, a.id), eq(payments.kind, "rent"), isNull(payments.voidedAt)),
    );
  return calculatePayoff({
    totalCents: a.rtoTotalCents,
    weeklyCents: a.weeklyRentCents,
    paidCents: rows.reduce((s, r) => s + r.amountCents, 0),
    termWeeks: a.rtoTermWeeks,
    startDate: formatInTimeZone(a.startedAt, "Africa/Johannesburg", "yyyy-MM-dd"),
    today: formatInTimeZone(new Date(), "Africa/Johannesburg", "yyyy-MM-dd"),
  });
}
