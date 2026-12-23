import { AlertTriangle, CalendarClock, CircleDollarSign, IdCard, Wrench } from "lucide-react";
import Link from "next/link";
import type { BikeCard, DriverCard, TodayCard } from "@/lib/queries/today";
import { formatCents, formatDate } from "@/lib/format";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { bikeMessage, dayWord, driverMessage } from "@/lib/messages";
import { sentLabel, weekdayName } from "@/lib/snooze";
import { cn } from "@/lib/utils";
import { PaymentForm } from "@/components/drivers/payment-form";
import { SendWhatsApp, SnoozeMenu, UnsnoozeButton } from "@/components/today/card-actions";

/** Status colour ramp. Every severity is also spelled out in a word chip, never colour alone. */
const SEVERITY = {
  warning: { box: "border-warning/30 bg-warning-surface", chip: "bg-warning/15 text-warning", word: "Due soon" },
  due: { box: "border-due/30 bg-due-surface", chip: "bg-due/15 text-due", word: "Due now" },
  danger: { box: "border-danger/30 bg-danger-surface", chip: "bg-danger/15 text-danger", word: "Overdue" },
} as const;

function Chip({ severity, children }: { severity: keyof typeof SEVERITY; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide", SEVERITY[severity].chip)}>
      {children}
    </span>
  );
}

function Footer({ card, now, children }: { card: TodayCard; now: Date; children?: React.ReactNode }) {
  const payDay = "payDay" in card ? card.payDay : null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {children}
      <SnoozeMenu cardKey={card.cardKey} payDayName={payDay !== null ? weekdayName(payDay) : null} />
      {card.lastSentAt ? (
        <span className="text-xs font-medium text-text-secondary">{sentLabel(card.lastSentAt, now)}</span>
      ) : null}
    </div>
  );
}

const SERVICE_SEVERITY = { overdue: "danger", due: "due", warning: "warning" } as const;

function BikeCardView({ card, now, snoozed }: { card: BikeCard; now: Date; snoozed: boolean }) {
  const worst = card.services[0]?.status;
  const severity =
    worst ? SERVICE_SEVERITY[worst] : card.movedWithoutEngine ? "danger" : card.planned.some((p) => p.daysUntil < 0) ? "danger" : card.stalledSince ? "warning" : "warning";

  const message =
    card.phoneE164 && card.driverName
      ? bikeMessage({
          driverName: card.driverName,
          registration: card.registration,
          services: card.services,
          planned: card.planned.map((p) => ({ label: p.label, whenText: dayWord(p.daysUntil) })),
          driverPays: card.driverPaysService,
          stalledText: card.stalledSince
            ? `No movement since ${formatDate(card.stalledSince, "d MMM, HH:mm")}`
            : null,
        })
      : null;

  return (
    <li className={cn("flex items-start gap-3 rounded-lg border p-4", SEVERITY[severity].box)}>
      <Wrench className="mt-0.5 size-5 shrink-0 text-text-secondary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/fleet/${card.bikeId}`} className="text-sm font-semibold text-foreground hover:underline">
            {card.registration}
          </Link>
          {card.driverName ? <span className="text-xs text-text-secondary">· {card.driverName}</span> : null}
          {card.driverPaysService ? <span className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-[11px] font-semibold text-text-secondary">Driver pays for servicing</span> : null}
        </div>
        <ul className="mt-2 flex flex-col gap-1.5">
          {card.services.map((s) => (
            <li key={s.scheduleId} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <Chip severity={SERVICE_SEVERITY[s.status]}>{SEVERITY[SERVICE_SEVERITY[s.status]].word}</Chip>
              {s.label}
              {s.remainingText ? <span className="text-xs text-text-secondary">{s.remainingText}</span> : null}
            </li>
          ))}
          {card.planned.map((p) => (
            <li key={p.plannedId} className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <CalendarClock className="size-4 text-text-secondary" aria-hidden="true" />
              <Chip severity={p.daysUntil < 0 ? "danger" : p.daysUntil === 0 ? "due" : "warning"}>
                {p.daysUntil < 0 ? "Missed" : "Planned"}
              </Chip>
              {p.label} {dayWord(p.daysUntil)}
              {p.note ? <span className="text-xs text-text-secondary">· {p.note}</span> : null}
            </li>
          ))}
          {card.movedWithoutEngine ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <AlertTriangle className="size-4 text-danger" aria-hidden="true" />
              <Chip severity="danger">Moved, engine off</Chip>
              About {(card.movedWithoutEngine.meters / 1000).toFixed(1)} km on {formatDate(card.movedWithoutEngine.at, "d MMM, HH:mm")}
            </li>
          ) : null}
          {card.zoneEntry ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
              <Chip severity="warning">Zone entry</Chip>
              {card.zoneEntry.name}
              {card.zoneEntry.count > 1 ? ` (${card.zoneEntry.count} times)` : ""}, last {formatDate(card.zoneEntry.at, "d MMM, HH:mm")}
            </li>
          ) : null}
          {card.stalledSince ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
              <Chip severity="warning">Not moving</Chip>
              No movement since {formatDate(card.stalledSince, "d MMM, HH:mm")}
            </li>
          ) : null}
        </ul>
        {snoozed ? (
          <div className="mt-3 flex items-center gap-2">
            <UnsnoozeButton cardKey={card.cardKey} />
            {card.snoozedUntil ? <span className="text-xs text-text-secondary">until {formatDate(card.snoozedUntil, "EEE d MMM")}</span> : null}
          </div>
        ) : (
          <Footer card={card} now={now}>
            {message && card.phoneE164 ? (
              <SendWhatsApp cardKey={card.cardKey} href={buildWhatsAppLink(card.phoneE164, message)} label="Message driver" />
            ) : null}
          </Footer>
        )}
      </div>
    </li>
  );
}

function licenceText(days: number): string {
  if (days < 0) return `expired ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
  if (days === 0) return "expires today";
  return `expires in ${days} day${days === 1 ? "" : "s"}`;
}

function DriverCardView({ card, now, snoozed }: { card: DriverCard; now: Date; snoozed: boolean }) {
  const behindTwo = (card.arrears?.weeksBehind ?? 0) >= 2;
  const severity: keyof typeof SEVERITY = behindTwo || (card.arrears && card.arrears.daysInArrears >= 14) ? "danger" : card.arrears ? "due" : "warning";

  const message = driverMessage({
    driverName: card.driverName,
    arrears: card.arrears,
    depositOutstandingCents: card.depositOutstandingCents,
    licence: card.licence ? { text: `your licence ${licenceText(card.licence.daysUntil)}` } : null,
  });

  const paymentAssignments = card.assignmentId && card.bikeRegistration
    ? [{ id: card.assignmentId, bikeRegistration: card.bikeRegistration, isOpen: true }]
    : [];
  const balance = card.arrears?.balanceCents ?? 0;
  const quick: { label: string; cents: number }[] = [];
  if (card.weeklyRentCents > 0) quick.push({ label: "Weekly", cents: card.weeklyRentCents });
  if (balance > 0 && balance !== card.weeklyRentCents) quick.push({ label: "Full balance", cents: balance });

  return (
    <li className={cn("flex items-start gap-3 rounded-lg border p-4", SEVERITY[severity].box)}>
      <CircleDollarSign className="mt-0.5 size-5 shrink-0 text-text-secondary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/drivers/${card.driverId}`} className="text-sm font-semibold text-foreground hover:underline">
            {card.driverName}
          </Link>
          {card.bikeRegistration ? <span className="text-xs text-text-secondary">· {card.bikeRegistration}</span> : null}
          {card.payDay !== null ? <span className="text-xs text-text-secondary">· pays {weekdayName(card.payDay)}s</span> : null}
        </div>

        <ul className="mt-2 flex flex-col gap-1.5">
          {card.arrears ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <Chip severity={severity}>{behindTwo ? "2+ weeks behind" : "Behind"}</Chip>
              Owes {formatCents(card.arrears.balanceCents)}
              <span className="text-xs text-text-secondary">
                {card.arrears.daysInArrears} day{card.arrears.daysInArrears === 1 ? "" : "s"} behind
                {card.arrears.weeksBehind > 0 ? ` · ${card.arrears.weeksBehind} week${card.arrears.weeksBehind === 1 ? "" : "s"} unpaid` : ""}
              </span>
            </li>
          ) : null}
          {card.depositOutstandingCents > 0 ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <Chip severity="due">Deposit</Chip>
              {formatCents(card.depositOutstandingCents)} still to come
            </li>
          ) : null}
          {card.licence ? (
            <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <IdCard className="size-4 text-text-secondary" aria-hidden="true" />
              <Chip severity={card.licence.daysUntil <= 7 ? "danger" : "warning"}>Licence</Chip>
              {licenceText(card.licence.daysUntil)}
              <span className="text-xs text-text-secondary">({formatDate(card.licence.expiresOn)})</span>
            </li>
          ) : null}
        </ul>

        {snoozed ? (
          <div className="mt-3 flex items-center gap-2">
            <UnsnoozeButton cardKey={card.cardKey} />
            {card.snoozedUntil ? <span className="text-xs text-text-secondary">until {formatDate(card.snoozedUntil, "EEE d MMM")}</span> : null}
          </div>
        ) : (
          <Footer card={card} now={now}>
            {paymentAssignments.length > 0 && (card.arrears || card.weeklyRentCents > 0) ? (
              <PaymentForm
                driverId={card.driverId}
                balanceCents={balance}
                assignments={paymentAssignments}
                initialAmountCents={card.weeklyRentCents > 0 ? card.weeklyRentCents : undefined}
                quickAmounts={quick}
                triggerLabel="Record payment"
              />
            ) : null}
            {paymentAssignments.length > 0 && card.depositOutstandingCents > 0 ? (
              <PaymentForm
                driverId={card.driverId}
                balanceCents={balance}
                assignments={paymentAssignments}
                initialAmountCents={card.depositOutstandingCents}
                initialKind="deposit"
                triggerLabel="Record deposit"
                triggerVariant="outline"
              />
            ) : null}
            <SendWhatsApp cardKey={card.cardKey} href={buildWhatsAppLink(card.phoneE164, message)} />
          </Footer>
        )}
      </div>
    </li>
  );
}

export function TodayCardView({ card, snoozed = false }: { card: TodayCard; snoozed?: boolean }) {
  const now = new Date();
  return card.kind === "bike" ? (
    <BikeCardView card={card} now={now} snoozed={snoozed} />
  ) : (
    <DriverCardView card={card} now={now} snoozed={snoozed} />
  );
}
