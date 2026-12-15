import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getCurrentOrg } from "@/lib/queries/org";
import { addDaysToDate, getWeeklyReport, latestCompletedWeekStart, weekStartFor } from "@/lib/queries/report";
import { formatCents, formatDate, formatKm } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { week } = await searchParams;
  const latest = latestCompletedWeekStart();
  const requested = typeof week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(week) ? weekStartFor(week) : latest;
  // Only completed weeks: a half-finished week would understate everything.
  const weekStart = requested > latest ? latest : requested;

  const org = await getCurrentOrg();
  const report = await getWeeklyReport(org.id, weekStart);
  const hasNext = addDaysToDate(weekStart, 7) <= latest;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-hero text-foreground">Weekly report</h1>
        <div className="mt-2 flex items-center gap-3 text-sm text-text-secondary">
          <Link
            href={`/reports?week=${addDaysToDate(weekStart, -7)}`}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Earlier
          </Link>
          <span className="font-medium text-foreground">
            {formatDate(report.weekStart, "EEE d MMM")} to {formatDate(report.weekEnd, "EEE d MMM yyyy")}
          </span>
          {hasNext ? (
            <Link
              href={`/reports?week=${addDaysToDate(weekStart, 7)}`}
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              Later
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-text-muted">
          Weeks run Tuesday to Monday. The report is also emailed to you every Tuesday.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Distance covered" value={formatKm(report.totalKm)} />
        <Stat label="Rent collected" value={formatCents(report.collectedCents)} />
        <Stat label="Rent charged" value={formatCents(report.chargedCents)} />
      </div>

      <Section title="Distance per bike">
        {report.bikes.length === 0 ? (
          <p className="text-sm text-text-secondary">No bikes yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {report.bikes.map((b) => (
              <li key={b.registration} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-foreground">{b.registration}</p>
                  <p className="text-xs text-text-secondary">{b.driverName ?? "Not assigned"}</p>
                </div>
                <p className="text-sm font-medium tabular-nums text-foreground">{formatKm(b.km)}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-text-muted">
          Based on odometer readings, so it&apos;s only as good as the readings that were recorded or synced.
        </p>
      </Section>

      <Section title="Still owing (right now)">
        {report.owing.length === 0 ? (
          <p className="text-sm text-text-secondary">Nobody owes anything.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {report.owing.map((d) => (
              <li key={d.name} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-foreground">{d.name}</p>
                  {d.daysInArrears > 0 ? (
                    <p className="text-xs text-danger">{d.daysInArrears} days behind</p>
                  ) : null}
                </div>
                <p className="text-sm font-medium tabular-nums text-foreground">{formatCents(d.balanceCents)}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {report.servicesDone.length > 0 ? (
        <Section title="Services done this week">
          <ul className="flex flex-col gap-1 text-sm text-foreground">
            {report.servicesDone.map((s, i) => (
              <li key={i}>
                {s.registration}: {s.label} ({formatDate(s.performedAt, "EEE d MMM")})
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {report.upcoming.length > 0 ? (
        <Section title="Planned for the next two weeks">
          <ul className="flex flex-col gap-1 text-sm text-foreground">
            {report.upcoming.map((s, i) => (
              <li key={i}>
                {s.registration}: {s.label} on {formatDate(s.plannedFor, "EEE d MMM")}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {report.stalled.length > 0 ? (
        <Section title="Bikes that haven't moved">
          <p className="text-sm text-foreground">{report.stalled.join(", ")}</p>
        </Section>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4">
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="mt-1 text-stat tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface-raised p-5">
      <h2 className="mb-3 text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}
