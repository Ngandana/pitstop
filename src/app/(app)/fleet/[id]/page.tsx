import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ChevronLeft, FileText, Pencil, Satellite, UserPlus } from "lucide-react";
import { getCurrentOrg } from "@/lib/queries/org";
import { getBikeDetail } from "@/lib/queries/fleet";
import { BikeStatusBadge } from "@/components/bike-status-badge";
import { StatusChangeForm } from "@/components/fleet/status-change-form";
import { ManualOdometerForm } from "@/components/fleet/manual-odometer-form";
import { TrackerReplacementForm } from "@/components/fleet/tracker-replacement-form";
import { MileageChart } from "@/components/fleet/mileage-chart";
import { ServiceScheduleList } from "@/components/fleet/service-schedule-list";
import { PlannedServices } from "@/components/fleet/planned-services";
import { LogServiceForm } from "@/components/fleet/log-service-form";
import { EndAssignmentForm } from "@/components/assignments/end-assignment-form";
import { EditAssignmentForm } from "@/components/assignments/edit-assignment-form";
import { PayoffLine } from "@/components/assignments/payoff-line";
import { LastSeen } from "@/components/fleet/last-seen";
import { ZoneEntries } from "@/components/fleet/zone-entries";
import { getBikePosition, getZoneVisitsForBike } from "@/lib/queries/tracking";
import { orgUsesPlatformCartrack } from "@/lib/queries/ownership";
import { getRentToOwnPayoff } from "@/lib/queries/payoff";
import { formatCents, formatDate, formatDateTime, formatKm } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function BikeDetailPage({ params }: PageProps<"/fleet/[id]">) {
  const { id } = await params;
  const org = await getCurrentOrg();
  const detail = await getBikeDetail(org.id, id);
  if (!detail) notFound();

  const {
    bike,
    openAssignment,
    assignments,
    statusHistory,
    recentReadings,
    schedules,
    serviceHistory,
    plannedServices,
    latestOdometerKm,
    lastSyncAttempt,
  } = detail;
  const [payoff, position, zoneVisits, canTrack] = await Promise.all([
    openAssignment ? getRentToOwnPayoff(org.id, openAssignment) : Promise.resolve(null),
    getBikePosition(org.id, bike.id),
    getZoneVisitsForBike(org.id, bike.id),
    bike.cartrackVehicleId ? orgUsesPlatformCartrack(org.id) : Promise.resolve(false),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/fleet"
          className="inline-flex items-center gap-1 text-sm text-text-secondary transition-colors duration-150 hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Fleet
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-hero text-foreground">{bike.registration}</h1>
            <p className="text-sm text-text-secondary">
              {bike.make} {bike.model}
              {bike.year ? ` · ${bike.year}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <BikeStatusBadge status={bike.status} />
            <Link
              href={`/fleet/${bike.id}/edit`}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-sunken"
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Link>
          </div>
        </div>
      </div>

      <p className="text-stat text-foreground">
        {latestOdometerKm !== null ? formatKm(latestOdometerKm) : "No readings yet"}
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {/* Current assignment */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Current assignment</h2>
            {openAssignment ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">{openAssignment.driverName}</p>
                    <p className="text-sm text-text-secondary">
                      Since {formatDate(openAssignment.startedAt)} · started at{" "}
                      {formatKm(openAssignment.startOdometerKm)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-foreground tabular-nums">
                      {formatCents(openAssignment.weeklyRentCents)}/wk
                    </p>
                    <p className="text-xs text-text-secondary tabular-nums">
                      Deposit {formatCents(openAssignment.depositCents)}
                    </p>
                  </div>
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
                <p className="text-sm text-text-secondary">This bike isn&apos;t assigned to a driver.</p>
                <Link
                  href={`/assignments/new?bikeId=${bike.id}`}
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors duration-150 hover:bg-accent/90"
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  Assign to a driver
                </Link>
              </div>
            )}
          </section>

          {/* Assignment history */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Assignment history</h2>
            {assignments.length === 0 ? (
              <p className="text-sm text-text-secondary">No assignments yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {assignments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-medium text-foreground">{a.driverName}</p>
                      <p className="text-xs text-text-secondary">
                        {formatDate(a.startedAt)} &ndash;{" "}
                        {a.endedAt ? formatDate(a.endedAt) : "ongoing"}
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

          {/* Mileage */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Mileage</h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                <Satellite className="size-3.5" aria-hidden="true" />
                {bike.cartrackVehicleId ? "Synced via Cartrack" : "No tracker linked — manual only"}
              </span>
            </div>

            {lastSyncAttempt && !lastSyncAttempt.succeeded ? (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-surface p-3 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                <div>
                  <p className="font-medium text-foreground">Last Cartrack sync didn&apos;t land</p>
                  <p className="text-xs text-text-secondary">{lastSyncAttempt.error}</p>
                </div>
              </div>
            ) : null}

            <div className="mb-4">
              <LastSeen
                bikeId={bike.id}
                canRefresh={canTrack}
                position={
                  position
                    ? {
                        latitude: position.latitude,
                        longitude: position.longitude,
                        description: position.description,
                        ignition: position.ignition,
                        whenText: formatDate(position.eventAt, "HH:mm, d MMM"),
                      }
                    : null
                }
              />
              {position?.movedWithoutEngineAt ? (
                <p className="mt-2 rounded-lg border border-danger/30 bg-danger-surface px-3 py-2 text-sm text-foreground">
                  Moved about {(position.movedWithoutEngineMeters! / 1000).toFixed(1)} km with the engine off, noticed {formatDate(position.movedWithoutEngineAt, "d MMM, HH:mm")}. Check where it is and who has it.
                </p>
              ) : null}
            </div>

            <MileageChart readings={recentReadings.map((r) => ({ km: r.readingKm, at: r.recordedAt }))} />

            <div className="mt-4 border-t border-border pt-4">
              <ManualOdometerForm bikeId={bike.id} />
            </div>

            {/* Rare enough to stay folded away, but it has to be reachable
                without help the moment a tracker is swapped. */}
            {bike.cartrackVehicleId ? (
              <details className="group mt-4 border-t border-border pt-4">
                <summary className="cursor-pointer list-none text-sm font-medium text-text-secondary transition-colors duration-200 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  Tracker replaced?
                </summary>
                <div className="mt-3">
                  <TrackerReplacementForm
                    bikeId={bike.id}
                    currentOffsetKm={bike.odometerOffsetKm}
                  />
                </div>
              </details>
            ) : null}

            {recentReadings.length > 0 ? (
              <ul className="mt-4 flex max-h-64 flex-col divide-y divide-border overflow-y-auto border-t border-border">
                {recentReadings.slice(0, 10).map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-text-secondary">{formatDateTime(r.recordedAt)}</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatKm(r.readingKm)}
                    </span>
                    <span className="text-xs text-text-muted capitalize">{r.source}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {bike.cartrackVehicleId ? <ZoneEntries visits={zoneVisits} /> : null}

          {/* Service history */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Service history</h2>
            {serviceHistory.length === 0 ? (
              <p className="text-sm text-text-secondary">No services logged yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {serviceHistory.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-medium text-foreground">{s.label}</p>
                      <p className="text-xs text-text-secondary">
                        {formatDate(s.performedAt)} at {formatKm(s.odometerKm)}
                        {s.workshopName ? ` · ${s.workshopName}` : ""}
                      </p>
                    </div>
                    {s.costCents !== null ? (
                      <p className="text-sm text-text-secondary tabular-nums">
                        {formatCents(s.costCents)}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-6">
          {/* Status change */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Change status</h2>
            <StatusChangeForm bikeId={bike.id} currentStatus={bike.status} />
          </section>

          {/* Service schedule */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Service schedule</h2>
              <LogServiceForm
                bikeId={bike.id}
                serviceTypes={schedules.map((s) => ({ serviceTypeId: s.serviceTypeId, label: s.label, due: s.status !== "ok" }))}
                latestKm={latestOdometerKm}
              />
            </div>
            <ServiceScheduleList schedules={schedules} />
          </section>

          <PlannedServices
            bikeId={bike.id}
            plans={plannedServices}
            serviceTypes={schedules.map((s) => ({ serviceTypeId: s.serviceTypeId, label: s.label }))}
          />

          {/* Status history */}
          <section className="rounded-xl border border-border bg-surface-raised p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Status history</h2>
            <ul className="flex flex-col divide-y divide-border">
              {statusHistory.map((h) => (
                <li key={h.id} className="py-2 text-sm">
                  <p className="text-foreground">
                    {h.fromStatus ? `${h.fromStatus} → ${h.toStatus}` : `Registered as ${h.toStatus}`}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {formatDateTime(h.changedAt)}
                    {h.reason ? ` · ${h.reason}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
