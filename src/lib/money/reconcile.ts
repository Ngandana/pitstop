import type { RentPeriod } from "./rent-period";

export type ExistingCharge = {
  id: string;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  waivedCents: number;
};

const key = (p: { periodStart: string; periodEnd: string; amountCents: number }) =>
  `${p.periodStart}|${p.periodEnd}|${p.amountCents}`;

/**
 * Rent charges are append-only, so correcting a handover (new start date,
 * pay day, billing mode...) never deletes or rewrites one. Instead:
 *  - an existing charge that no longer belongs (different period or amount)
 *    is waived in full, and
 *  - any period that should exist but doesn't gets a new charge.
 * A charge that still matches keeps whatever adjustment the owner gave it.
 */
export function planChargeChanges(
  existing: ExistingCharge[],
  ideal: RentPeriod[],
): { waive: { id: string; newWaivedCents: number }[]; insert: RentPeriod[] } {
  const idealKeys = new Set(ideal.map(key));
  const existingKeys = new Set(existing.map(key));

  const waive = existing
    .filter((c) => !idealKeys.has(key(c)) && c.waivedCents < c.amountCents)
    .map((c) => ({ id: c.id, newWaivedCents: c.amountCents }));
  const insert = ideal.filter((p) => !existingKeys.has(key(p)));
  return { waive, insert };
}
