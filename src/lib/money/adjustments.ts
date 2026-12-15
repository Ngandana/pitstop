import { daysBetween } from "./rent-period";

export type AdjustableCharge = {
  id: string;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  waivedCents: number;
};

/**
 * Applies `totalPaidCents` to charges oldest-first (the same FIFO rule the
 * arrears figure uses) and returns what is still unpaid on each charge.
 * Used to "write off the rest" without touching anything that was paid.
 */
export function unpaidPerCharge(
  charges: AdjustableCharge[],
  totalPaidCents: number,
): { id: string; unpaidCents: number }[] {
  const sorted = [...charges].sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  let remaining = totalPaidCents;
  const result: { id: string; unpaidCents: number }[] = [];
  for (const c of sorted) {
    const net = c.amountCents - c.waivedCents;
    const covered = Math.min(Math.max(remaining, 0), net);
    remaining -= covered;
    const unpaid = net - covered;
    if (unpaid > 0) result.push({ id: c.id, unpaidCents: unpaid });
  }
  return result;
}

/**
 * When a bike comes back on `returnDate`, rent runs up to and including that
 * day. Weeks that start after it are waived in full; the week it falls in is
 * cut to the days actually used (weekly rent / 7 per day). Only ever raises a
 * waiver (an amount the owner already waived stays waived).
 */
export function returnDateWaivers(
  charges: AdjustableCharge[],
  weeklyRentCents: number,
  returnDate: string,
): { id: string; newWaivedCents: number }[] {
  const out: { id: string; newWaivedCents: number }[] = [];
  for (const c of charges) {
    let target = 0;
    if (c.periodStart > returnDate) {
      target = c.amountCents;
    } else if (c.periodEnd > returnDate) {
      const usedDays = daysBetween(c.periodStart, returnDate) + 1;
      const usedCents = Math.round((weeklyRentCents / 7) * usedDays);
      target = Math.max(c.amountCents - usedCents, 0);
    }
    if (target > c.waivedCents) out.push({ id: c.id, newWaivedCents: target });
  }
  return out;
}
