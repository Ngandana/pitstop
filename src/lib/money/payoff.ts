import { daysBetween } from "./rent-period";

export type Payoff = {
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  /** Weeks of instalments still needed at the agreed weekly amount. */
  weeksRemaining: number;
  /** Projected last-payment date if the weekly instalment keeps being paid. */
  projectedFinish: string;
  /** 0..1 */
  progress: number;
  /** Weeks left on the agreed term, if there is one (negative once past it). */
  termWeeksLeft: number | null;
};

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** How far a rent-to-own deal has got: paid so far, what's left, and when it ends at the current pace. */
export function calculatePayoff(params: {
  totalCents: number;
  weeklyCents: number;
  paidCents: number;
  termWeeks: number | null;
  startDate: string;
  today: string;
}): Payoff {
  const { totalCents, weeklyCents, paidCents, termWeeks, startDate, today } = params;
  const balanceCents = Math.max(totalCents - paidCents, 0);
  const weeksRemaining = weeklyCents > 0 ? Math.ceil(balanceCents / weeklyCents) : 0;
  const weeksElapsed = Math.floor(daysBetween(startDate, today) / 7);
  return {
    totalCents,
    paidCents,
    balanceCents,
    weeksRemaining,
    projectedFinish: addDays(today, weeksRemaining * 7),
    progress: totalCents > 0 ? Math.min(paidCents / totalCents, 1) : 0,
    termWeeksLeft: termWeeks !== null ? termWeeks - weeksElapsed : null,
  };
}
