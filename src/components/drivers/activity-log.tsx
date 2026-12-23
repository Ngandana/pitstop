import { formatCents, formatDateTime } from "@/lib/format";
import type { ActivityRow } from "@/lib/queries/audit";

const LABELS: Record<string, string> = {
  "payment.recorded": "Recorded a payment",
  "payment.voided": "Voided a payment",
  "payments.recorded_later": "Added past payments",
  "charge.adjusted": "Adjusted a rent charge",
  "balance.written_off": "Wrote off a balance",
  "account.closed": "Closed the account (settled)",
  "account.written_off": "Closed the account (written off)",
  "account.reopened": "Reopened the account",
  "assignment.edited": "Edited the handover",
};

function describe(a: ActivityRow): string {
  const d = a.detail ?? {};
  const cents = (k: string) => (typeof d[k] === "number" ? formatCents(d[k] as number) : null);
  const parts: string[] = [];
  const amount = cents("amountCents") ?? cents("waivedCents") ?? cents("totalCents");
  if (amount) parts.push(amount);
  if (a.action === "charge.adjusted") {
    const before = cents("waivedBeforeCents");
    const after = cents("waivedAfterCents");
    if (before && after) parts.push(`waived ${before} to ${after}`);
  }
  if (typeof d.reason === "string") parts.push(d.reason);
  if (typeof d.note === "string") parts.push(d.note);
  if (Array.isArray(d.changes)) parts.push((d.changes as string[]).join("; "));
  return parts.join(" · ");
}

/** Read-only trail of money and account changes: who, what and when. */
export function ActivityLog({ rows }: { rows: ActivityRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="rounded-xl border border-border bg-surface-raised p-5">
      <h2 className="mb-1 text-sm font-semibold text-foreground">Activity</h2>
      <p className="mb-3 text-xs text-text-secondary">Who recorded or changed money on this account, and when.</p>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="py-2 text-sm">
            <p className="font-medium text-foreground">{LABELS[r.action] ?? r.action}</p>
            <p className="text-xs text-text-secondary">
              {formatDateTime(r.at)}
              {r.userEmail ? ` · ${r.userEmail}` : ""}
            </p>
            {describe(r) ? <p className="text-xs text-text-secondary">{describe(r)}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
