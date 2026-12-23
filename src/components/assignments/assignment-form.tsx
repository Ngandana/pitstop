"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { HandoverPhotoCapture, type PhotoState } from "./handover-photo-capture";
import { HANDOVER_PHOTO_ANGLES } from "@/lib/validation/assignments";
import { computeNextRentPeriod } from "@/lib/money/rent-period";
import { formatCents, formatDate } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { AgreementFields, type BillingMode } from "./agreement-fields";
import { createAssignment } from "@/app/(app)/assignments/actions";
import type { FormResult } from "@/app/(app)/fleet/actions";

const WEEKDAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

export function AssignmentForm({
  bikes,
  drivers,
  defaultBikeId,
  defaultDriverId,
  defaultWeeklyRentRands,
  defaultDepositRands,
}: {
  bikes: { id: string; registration: string; make: string; model: string }[];
  drivers: { id: string; fullName: string; phoneE164: string }[];
  defaultBikeId?: string;
  defaultDriverId?: string;
  /** From Settings' rent policy defaults (§7) — pre-fills only, never required. */
  defaultWeeklyRentRands?: number | null;
  defaultDepositRands?: number | null;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<FormResult | null>(null);
  const [photos, setPhotos] = useState<PhotoState>({});
  const [billingMode, setBillingMode] = useState<BillingMode>("prorata");
  const formRef = useRef<HTMLFormElement>(null);
  const pendingData = useRef<FormData | null>(null);
  const [review, setReview] = useState<{ label: string; value: string }[] | null>(null);

  // en-CA formats as YYYY-MM-DD
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()),
  );
  const [startDate, setStartDate] = useState(today);
  const [weeklyRent, setWeeklyRent] = useState(String(defaultWeeklyRentRands ?? ""));
  const [dueWeekday, setDueWeekday] = useState(3);

  const isPastHandover = startDate !== "" && startDate < today;
  const weeklyRentCents = Math.round(Number(weeklyRent) * 100);
  const firstCharge =
    startDate && weeklyRentCents > 0
      ? computeNextRentPeriod({
          startedAt: startDate,
          rentDueWeekday: dueWeekday,
          weeklyRentCents,
          lastChargePeriodEnd: null,
          billingMode,
        })
      : null;

  // null = follow the calculated amount; a string = the owner typed their own.
  const [firstRentInput, setFirstRentInput] = useState<string | null>(null);

  const allPhotosCaptured = HANDOVER_PHOTO_ANGLES.every((angle) => photos[angle]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!allPhotosCaptured && !isPastHandover) {
      setResult({ ok: false, error: "All six condition photos are required." });
      return;
    }

    const formData = new FormData(e.currentTarget);
    for (const angle of HANDOVER_PHOTO_ANGLES) {
      const file = photos[angle];
      if (file) formData.set(`photo_${angle}`, file, `${angle}.jpg`);
    }

    // Show everything on one screen first, so a wrong date, rent, deposit or phone is caught before saving.
    const bike = bikes.find((b) => b.id === formData.get("bikeId"));
    const driver = drivers.find((d) => d.id === formData.get("driverId"));
    const rands = (v: FormDataEntryValue | null) => (v === null || v === "" ? 0 : Math.round(Number(v) * 100));
    const rows = [
      { label: "Driver", value: driver ? driver.fullName : "Not chosen" },
      { label: "WhatsApp number", value: driver ? formatPhone(driver.phoneE164) : "-" },
      { label: "Bike", value: bike ? `${bike.registration} (${bike.make} ${bike.model})` : "Not chosen" },
      { label: "Handover date", value: startDate ? formatDate(startDate) : "Not set" },
      { label: "Weekly rent", value: formatCents(rands(formData.get("weeklyRentRands"))) },
      { label: "Pay day", value: WEEKDAYS[Number(formData.get("rentDueWeekday"))]?.label ?? "-" },
      { label: "Deposit agreed", value: formatCents(rands(formData.get("depositRands"))) },
      { label: "Deposit received now", value: formatCents(rands(formData.get("depositReceivedRands"))) },
      {
        label: "First rent",
        value: firstCharge
          ? billingMode === "whole_weeks" && firstCharge.periodStart > today
            ? `Starts ${formatDate(firstCharge.periodStart)}`
            : `${formatCents(rands(formData.get("firstRentRands")))} for ${formatDate(firstCharge.periodStart)} to ${formatDate(firstCharge.periodEnd)}`
          : "-",
      },
      { label: "Billing", value: billingMode === "whole_weeks" ? "Whole weeks from the first pay day" : "Pro rata from the handover day" },
      {
        label: "Agreement",
        value:
          formData.get("agreementType") === "rent_to_own"
            ? `Rent-to-own, ${formatCents(rands(formData.get("rtoTotalRands")))} over ${formData.get("rtoTermWeeks") || "?"} weeks`
            : "Rental",
      },
      { label: "Starting odometer", value: `${formData.get("startOdometerKm") ?? ""} km` },
    ];
    pendingData.current = formData;
    setReview(rows);
  }

  function confirmAndSave() {
    const formData = pendingData.current;
    if (!formData) return;
    setReview(null);
    startTransition(async () => {
      const outcome = await createAssignment(formData);
      // A successful action calls redirect(), which throws internally and
      // never returns — so reaching here at all means it didn't redirect,
      // i.e. it's an error result.
      setResult(outcome);
    });
  }

  if (bikes.length === 0 || drivers.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-surface-sunken px-4 py-3 text-sm text-text-secondary">
        {bikes.length === 0
          ? "Every bike already has an active assignment."
          : "Every driver already has an active assignment."}{" "}
        End one first, or register a new bike/driver.
      </p>
    );
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
      {result && !result.ok ? (
        <p className="rounded-lg border border-danger/30 bg-danger-surface px-4 py-3 text-sm text-danger">
          {result.error}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="bikeId">Bike</Label>
          <select
            id="bikeId"
            name="bikeId"
            required
            disabled={pending}
            defaultValue={defaultBikeId ?? ""}
            className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="" disabled>
              Choose a bike
            </option>
            {bikes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.registration} — {b.make} {b.model}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="driverId">Driver</Label>
          <select
            id="driverId"
            name="driverId"
            required
            disabled={pending}
            defaultValue={defaultDriverId ?? ""}
            className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="" disabled>
              Choose a driver
            </option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:max-w-xs">
        <Label htmlFor="startDate">Date the driver got the bike</Label>
        <Input
          id="startDate"
          name="startDate"
          type="date"
          required
          max={today}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          disabled={pending}
        />
        <p className="text-xs text-text-secondary">Change this if you&apos;re recording it later.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="weeklyRentRands">Weekly rent (R)</Label>
          <Input
            id="weeklyRentRands"
            name="weeklyRentRands"
            type="number"
            inputMode="decimal"
            step="0.01"
            required
            disabled={pending}
            value={weeklyRent}
            onChange={(e) => setWeeklyRent(e.target.value)}
            placeholder="850"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="depositRands">Deposit agreed (R)</Label>
          <Input
            id="depositRands"
            name="depositRands"
            type="number"
            inputMode="decimal"
            step="0.01"
            defaultValue={defaultDepositRands ?? 0}
            disabled={pending}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="startOdometerKm">Starting odometer (km)</Label>
          <Input
            id="startOdometerKm"
            name="startOdometerKm"
            type="number"
            inputMode="numeric"
            required
            disabled={pending}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:max-w-xs">
        <Label htmlFor="rentDueWeekday">Rent due day</Label>
        <select
          id="rentDueWeekday"
          name="rentDueWeekday"
          value={dueWeekday}
          onChange={(e) => setDueWeekday(Number(e.target.value))}
          disabled={pending}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {WEEKDAYS.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </div>

      {firstCharge ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-sunken px-4 py-3">
          <Label htmlFor="firstRentRands">
            Rent for the first period, {formatDate(firstCharge.periodStart)} to{" "}
            {formatDate(firstCharge.periodEnd)} (R)
          </Label>
          <Input
            id="firstRentRands"
            name="firstRentRands"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={firstRentInput ?? (firstCharge.amountCents / 100).toFixed(2)}
            onChange={(e) => setFirstRentInput(e.target.value)}
            disabled={pending}
            className="sm:max-w-xs"
          />
          <p className="text-xs text-text-secondary">
            Calculated: {formatCents(firstCharge.amountCents)} (weekly rent &divide; 7 for each day until{" "}
            {WEEKDAYS[dueWeekday].label}). Type whatever you agreed with the driver; that&apos;s what gets
            charged. After that: {formatCents(weeklyRentCents)} every {WEEKDAYS[dueWeekday].label}.
            {firstRentInput !== null ? (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => setFirstRentInput(null)}
                  className="cursor-pointer font-medium text-foreground underline underline-offset-2"
                >
                  Use the calculated amount
                </button>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="depositReceivedRands">Deposit received now (R)</Label>
          <Input
            id="depositReceivedRands"
            name="depositReceivedRands"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="0"
            disabled={pending}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="depositMethod">Paid by</Label>
          <select
            id="depositMethod"
            name="depositMethod"
            defaultValue="cash"
            disabled={pending}
            className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="cash">Cash</option>
            <option value="eft">EFT</option>
            <option value="payshap">PayShap</option>
            <option value="capitec_pay">Capitec Pay</option>
            <option value="instant_eft">Instant EFT</option>
            <option value="other">Other</option>
          </select>
        </div>
        <p className="self-end text-xs text-text-secondary">
          The deposit is tracked on its own. It never counts as rent paid.
        </p>
      </div>

      <AgreementFields
        billingMode={billingMode}
        onBillingModeChange={setBillingMode}
        weeklyRentCents={weeklyRentCents > 0 ? weeklyRentCents : 0}
        disabled={pending}
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes (optional)</Label>
        <Textarea id="notes" name="notes" disabled={pending} rows={3} />
      </div>

      <div>
        <Label className="mb-2 block">Condition photos</Label>
        <p className="mb-3 text-sm text-text-secondary">
          Front, rear, both sides, the odometer, and any existing damage — this is what settles a
          dispute later.
          {isPastHandover
            ? " This is a past handover, so photos are optional. Attach any you have now: they can't be added after saving yet."
            : ""}
        </p>
        <HandoverPhotoCapture photos={photos} onPhotosChange={setPhotos} />
      </div>

      {review ? (
        <div role="dialog" aria-label="Check the handover" className="flex flex-col gap-3 rounded-xl border-2 border-accent/40 bg-surface-raised p-4">
          <h2 className="text-sm font-semibold text-foreground">Check this before saving</h2>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]">
            {review.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-text-secondary">{r.label}</dt>
                <dd className="font-medium text-foreground">{r.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={confirmAndSave} disabled={pending} className="h-11">
              Looks right, save
            </Button>
            <Button type="button" variant="outline" onClick={() => setReview(null)} className="h-11">
              Go back and change
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button type="submit" disabled={pending} className="h-11">
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : (
              "Review and hand over"
            )}
          </Button>
        </div>
      )}
    </form>
  );
}
