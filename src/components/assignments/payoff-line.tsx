import { formatCents, formatDate } from "@/lib/format";
import type { Payoff } from "@/lib/money/payoff";

/** Rent-to-own progress: paid so far, what is left, and the projected finish. */
export function PayoffLine({ payoff }: { payoff: Payoff }) {
  const pct = Math.round(payoff.progress * 100);
  return (
    <div className="rounded-lg border border-border bg-surface-sunken p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">Rent-to-own</p>
        <p className="text-xs text-text-secondary">{pct}% of {formatCents(payoff.totalCents)} paid</p>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Rent-to-own paid so far"
      >
        <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-text-secondary">Paid so far</dt>
          <dd className="font-medium tabular-nums text-foreground">{formatCents(payoff.paidCents)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">Still to pay</dt>
          <dd className="font-medium tabular-nums text-foreground">{formatCents(payoff.balanceCents)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">Weeks to go</dt>
          <dd className="font-medium tabular-nums text-foreground">
            {payoff.weeksRemaining}
            {payoff.termWeeksLeft !== null ? ` (term: ${payoff.termWeeksLeft} left)` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">Done around</dt>
          <dd className="font-medium text-foreground">{payoff.balanceCents === 0 ? "Paid off" : formatDate(payoff.projectedFinish)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-text-secondary">
        At the weekly instalment. The driver covers servicing under this agreement. The deposit is not counted towards the price.
      </p>
    </div>
  );
}
