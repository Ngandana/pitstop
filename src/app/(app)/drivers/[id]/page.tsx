import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FileText, Pencil, IdCard, Phone, Bike as BikeIcon } from "lucide-react";
import { getCurrentOrg } from "@/lib/queries/org";
import { getDriverDetail } from "@/lib/queries/drivers";
import { getDriverMoneySummary } from "@/lib/queries/money";
import { getDriverActivity } from "@/lib/queries/audit";
import { getZoneVisitsForDriver } from "@/lib/queries/tracking";
import { ZoneEntries } from "@/components/fleet/zone-entries";
import { CloseAccountForm } from "@/components/drivers/close-account-form";
import { ActivityLog } from "@/components/drivers/activity-log";
import { DriverDocuments } from "@/components/drivers/driver-documents";
import { getDriverDocuments } from "@/lib/queries/documents";
import { getDriverPhotoUrl, getPaymentProofUrl } from "@/lib/storage";
import { EndAssignmentForm } from "@/components/assignments/end-assignment-form";
import { EditAssignmentForm } from "@/components/assignments/edit-assignment-form";
import { PayoffLine } from "@/components/assignments/payoff-line";
import { getRentToOwnPayoff } from "@/lib/queries/payoff";
import { PaymentForm } from "@/components/drivers/payment-form";
import { PastPaymentsForm } from "@/components/drivers/past-payments-form";
import { SettleBalanceForm } from "@/components/drivers/settle-balance-form";
import { DriverMoneySection } from "@/components/drivers/driver-money-section";
import { DriverAvatar } from "@/components/drivers/driver-avatar";
import { formatCents, formatDate, formatKm } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

export default async function DriverDetailPage({ params }: PageProps<"/drivers/[id]">) {
  const { id } = await params;
  const org = await getCurrentOrg();
  const detail = await getDriverDetail(org.id, id);
  if (!detail) notFound();

  const { driver, openAssignment, assignments } = detail;
  const [money, activity, documents, zoneVisits] = await Promise.all([
    getDriverMoneySummary(id),
    getDriverActivity(org.id, id),
    getDriverDocuments(org.id, id),
    getZoneVisitsForDriver(org.id, id),
  ]);
  const photoUrl = driver.photoStorageKey ? await getDriverPhotoUrl(driver.photoStorageKey) : null;

  const paymentsWithProof = await Promise.all(
    money.payments.map(async (p) => ({
      ...p,
      proofUrl: p.proofStorageKey ? await getPaymentProofUrl(p.proofStorageKey) : null,
    })),
  );

  const payoff = openAssignment ? await getRentToOwnPayoff(org.id, openAssignment) : null;
  const owing = money.balanceCents > 0;
  const paymentAssignments = assignments.map((a) => ({
    id: a.id,
    bikeRegistration: a.bikeRegistration,
    isOpen: a.endedAt === null,
  }));
  // Deposit agreed on the current (or most recent) assignment.
  const depositAgreedCents = (openAssignment ?? assignments[0])?.depositCents ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/drivers"
          className="inline-flex items-center gap-1 text-sm text-text-secondary transition-colors duration-150 hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Drivers
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <DriverAvatar photoUrl={photoUrl} name={driver.fullName} size="size-14" />
            <h1 className="text-hero text-foreground">{driver.fullName}</h1>
          </div>
          <Link
            href={`/drivers/${driver.id}/edit`}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-sunken"
          >
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </Link>
        </div>
      </div>

      {driver.closedKind ? (
        <div className="rounded-lg border border-border bg-surface-sunken p-3 text-sm">
          <p className="font-medium text-foreground">
            {driver.closedKind === "written_off" ? "Account closed: written off" : "Account closed: settled"}
            {driver.endedAt ? ` on ${formatDate(driver.endedAt)}` : ""}
          </p>
          {driver.closedNote ? <p className="mt-0.5 text-text-secondary">{driver.closedNote}</p> : null}
          <p className="mt-0.5 text-xs text-text-secondary">
            They no longer appear on Today or in the weekly report. All history is kept.
          </p>
        </div>
      ) : null}

      {!driver.closedKind && money.weeksBehind >= 2 ? (
        <div role="alert" className="rounded-lg border border-danger/30 bg-danger-surface p-3 text-sm font-medium text-foreground">
          {money.weeksBehind} weeks of rent unpaid. This is past the two-weeks-behind limit.
        </div>
      ) : null}

      <div className="flex flex-wrap gap-4 text-sm text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <Phone className="size-4" aria-hidden="true" />
          {formatPhone(driver.phoneE164)}
        </span>
        {driver.licenceNumber ? (
          <span className="inline-flex items-center gap-1.5">
            <IdCard className="size-4" aria-hidden="true" />
            {driver.licenceNumber}
            {driver.licenceExpiresOn ? ` · expires ${formatDate(driver.licenceExpiresOn)}` : ""}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-text-secondary">Balance</p>
          <p className={cn("text-stat", owing ? "text-danger" : "text-foreground")}>
            {formatCents(money.balanceCents)}
          </p>
          {money.daysInArrears > 0 ? (
            <p className="text-sm text-danger">
              {money.daysInArrears} day{money.daysInArrears === 1 ? "" : "s"} behind
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <PaymentForm
            driverId={driver.id}
            balanceCents={money.balanceCents}
            assignments={paymentAssignments}
          />
          <PastPaymentsForm driverId={driver.id} assignments={paymentAssignments} />
          <SettleBalanceForm driverId={driver.id} balanceCents={money.balanceCents} />
          <CloseAccountForm
            driverId={driver.id}
            balanceCents={money.balanceCents}
            hasBike={!!openAssignment}
            closedKind={driver.closedKind}
          />
        </div>
      </div>

      <DepositSummary
        agreedCents={depositAgreedCents}
        receivedCents={money.depositReceivedCents}
      />

      <section className="rounded-xl border border-border bg-surface-raised p-5">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Current bike</h2>
        {openAssignment ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <BikeIcon className="size-4" aria-hidden="true" />
                  {openAssignment.bikeRegistration}
                </p>
                <p className="text-sm text-text-secondary">
                  Since {formatDate(openAssignment.startedAt)} · started at{" "}
                  {formatKm(openAssignment.startOdometerKm)}
                </p>
              </div>
              <p className="font-semibold text-foreground tabular-nums">
                {formatCents(openAssignment.weeklyRentCents)}/wk
              </p>
            </div>
            {payoff ? <PayoffLine payoff={payoff} /> : null}
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/contracts/${openAssignment.id}`}
                target="_blank"
                className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-sunken"
              >
                <FileText className="size-4" aria-hidden="true" />
                Agreement
              </Link>
              <EditAssignmentForm
                assignmentId={openAssignment.id}
                startDate={formatDate(openAssignment.startedAt, "yyyy-MM-dd")}
                weeklyRentCents={openAssignment.weeklyRentCents}
                depositCents={openAssignment.depositCents}
                rentDueWeekday={openAssignment.rentDueWeekday}
                billingMode={openAssignment.billingMode}
                agreementType={openAssignment.agreementType}
                rtoTotalCents={openAssignment.rtoTotalCents}
                rtoTermWeeks={openAssignment.rtoTermWeeks}
                notes={openAssignment.notes}
              />
              <EndAssignmentForm
                assignmentId={openAssignment.id}
                minOdometerKm={openAssignment.startOdometerKm}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-text-secondary">Not currently assigned a bike.</p>
            <Link
              href={`/assignments/new?driverId=${driver.id}`}
              className="inline-flex h-11 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors duration-150 hover:bg-accent/90"
            >
              Assign a bike
            </Link>
          </div>
        )}
      </section>

      <DriverMoneySection driverId={driver.id} charges={money.charges} paymentsList={paymentsWithProof} />

      <DriverDocuments driverId={driver.id} documents={documents} />

      <ZoneEntries visits={zoneVisits} showDriver={false} showBike />
      <ActivityLog rows={activity} />

      <section className="rounded-xl border border-border bg-surface-raised p-5">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Assignment history</h2>
        {assignments.length === 0 ? (
          <p className="text-sm text-text-secondary">No assignments yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {assignments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium text-foreground">{a.bikeRegistration}</p>
                  <p className="text-xs text-text-secondary">
                    {formatDate(a.startedAt)} &ndash; {a.endedAt ? formatDate(a.endedAt) : "ongoing"}
                    {a.endReason ? ` (${a.endReason})` : ""}
                  </p>
                </div>
                <p className="text-sm text-text-secondary tabular-nums">
                  {formatCents(a.weeklyRentCents)}/wk
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DepositSummary({ agreedCents, receivedCents }: { agreedCents: number; receivedCents: number }) {
  if (agreedCents === 0 && receivedCents === 0) return null;
  const outstanding = agreedCents - receivedCents;
  return (
    <p className="text-sm text-text-secondary">
      Deposit: {formatCents(receivedCents)} received of {formatCents(agreedCents)} agreed
      {outstanding > 0 ? ` (${formatCents(outstanding)} still to come)` : outstanding < 0 ? " (more than agreed)" : ""}.
      Deposits are kept separate and never count as rent paid.
    </p>
  );
}
