/**
 * §5: "A Vercel Cron job generates one rent_charge per open assignment
 * per week, on the assignment's rent_due_weekday. Pro-rate the first
 * week if the assignment started mid-period (1/7 of weekly rent per
 * day)."
 *
 * Model: the first-ever period for an assignment is clipped to its
 * start date — short, prorated, running until the day before the next
 * occurrence of rent_due_weekday (or a full clean week if the
 * assignment happened to start exactly on the due weekday). Every
 * period after that is a clean 7-day block anchored to that weekday.
 *
 * Dates are plain 'YYYY-MM-DD' strings throughout — rent periods are a
 * calendar concept (whole days in Africa/Johannesburg), not instants.
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function weekdayOf(dateString: string): number {
  // A date-only string has no timezone ambiguity to resolve — SAST has
  // no DST, so "which calendar day is this" and "what weekday is that"
  // never depend on time-of-day here.
  return new Date(`${dateString}T00:00:00Z`).getUTCDay();
}

function addDays(dateString: string, days: number): string {
  const d = new Date(`${dateString}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / MS_PER_DAY);
}

export type RentPeriod = { periodStart: string; periodEnd: string; amountCents: number };

/** "prorata": charge the days from the handover to the first pay day. "whole_weeks": rent starts on the first pay day. */
export type BillingMode = "prorata" | "whole_weeks";

export function computeNextRentPeriod(params: {
  startedAt: string;
  rentDueWeekday: number;
  weeklyRentCents: number;
  /** null if no charge has ever been generated for this assignment. */
  lastChargePeriodEnd: string | null;
  billingMode?: BillingMode;
}): RentPeriod {
  const { startedAt, rentDueWeekday, weeklyRentCents, lastChargePeriodEnd, billingMode = "prorata" } = params;

  if (lastChargePeriodEnd === null && billingMode === "whole_weeks") {
    // Whole weeks: nothing is charged for the days before the first pay day.
    const wait = (rentDueWeekday - weekdayOf(startedAt) + 7) % 7;
    const periodStart = addDays(startedAt, wait);
    return { periodStart, periodEnd: addDays(periodStart, 6), amountCents: weeklyRentCents };
  }

  if (lastChargePeriodEnd === null) {
    const startWeekday = weekdayOf(startedAt);
    if (startWeekday === rentDueWeekday) {
      return { periodStart: startedAt, periodEnd: addDays(startedAt, 6), amountCents: weeklyRentCents };
    }

    const daysUntilDue = (rentDueWeekday - startWeekday + 7) % 7; // 1..6, since startWeekday !== rentDueWeekday
    const periodEnd = addDays(startedAt, daysUntilDue - 1);
    const amountCents = Math.round((weeklyRentCents / 7) * daysUntilDue);
    return { periodStart: startedAt, periodEnd, amountCents };
  }

  const periodStart = addDays(lastChargePeriodEnd, 1);
  return { periodStart, periodEnd: addDays(periodStart, 6), amountCents: weeklyRentCents };
}

/**
 * Every rent period that should exist from the handover up to `asOf`
 * (periods that have begun). `firstOverrideCents` replaces the first
 * period's calculated amount (an amount the owner agreed).
 */
export function idealPeriods(params: {
  startedAt: string;
  rentDueWeekday: number;
  weeklyRentCents: number;
  billingMode: BillingMode;
  asOf: string;
  firstOverrideCents?: number | null;
}): RentPeriod[] {
  const out: RentPeriod[] = [];
  let lastEnd: string | null = null;
  for (let i = 0; i < 120; i++) {
    const next = computeNextRentPeriod({
      startedAt: params.startedAt,
      rentDueWeekday: params.rentDueWeekday,
      weeklyRentCents: params.weeklyRentCents,
      lastChargePeriodEnd: lastEnd,
      billingMode: params.billingMode,
    });
    if (next.periodStart > params.asOf) break;
    out.push(i === 0 && params.firstOverrideCents != null ? { ...next, amountCents: params.firstOverrideCents } : next);
    lastEnd = next.periodEnd;
  }
  return out;
}
