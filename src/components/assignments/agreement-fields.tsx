"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCents } from "@/lib/format";

export type BillingMode = "prorata" | "whole_weeks";
export type AgreementType = "rental" | "rent_to_own";

/**
 * How the deal works: billing for the first part-week, and whether this is a
 * plain rental or rent-to-own (total price + term, so the app can show the payoff).
 */
export function AgreementFields({
  billingMode,
  onBillingModeChange,
  defaultAgreementType = "rental",
  defaultTotalRands,
  defaultTermWeeks,
  weeklyRentCents,
  disabled,
}: {
  billingMode: BillingMode;
  onBillingModeChange: (m: BillingMode) => void;
  defaultAgreementType?: AgreementType;
  defaultTotalRands?: number | null;
  defaultTermWeeks?: number | null;
  weeklyRentCents: number;
  disabled?: boolean;
}) {
  const [agreement, setAgreement] = useState<AgreementType>(defaultAgreementType);
  const [total, setTotal] = useState(defaultTotalRands ? String(defaultTotalRands) : "");
  const [term, setTerm] = useState(defaultTermWeeks ? String(defaultTermWeeks) : "");

  const totalCents = Math.round(Number(total) * 100);
  const impliedWeeks = weeklyRentCents > 0 && totalCents > 0 ? Math.ceil(totalCents / weeklyRentCents) : null;

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium text-foreground">How is the first part-week charged?</legend>
        <label className="flex items-start gap-2 text-sm text-text-secondary">
          <input type="radio" name="billingMode" value="prorata" checked={billingMode === "prorata"} onChange={() => onBillingModeChange("prorata")} className="mt-1" />
          <span>
            <span className="font-medium text-foreground">Pro rata from the handover day.</span> Each day until the pay
            day is weekly rent &divide; 7.
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-text-secondary">
          <input type="radio" name="billingMode" value="whole_weeks" checked={billingMode === "whole_weeks"} onChange={() => onBillingModeChange("whole_weeks")} className="mt-1" />
          <span>
            <span className="font-medium text-foreground">Whole weeks from the first pay day.</span> Nothing is charged
            for the days before it.
          </span>
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium text-foreground">Type of agreement</legend>
        <label className="flex items-start gap-2 text-sm text-text-secondary">
          <input type="radio" name="agreementType" value="rental" checked={agreement === "rental"} onChange={() => setAgreement("rental")} className="mt-1" />
          <span>
            <span className="font-medium text-foreground">Rental.</span> Rent runs until the bike comes back. You cover
            servicing.
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-text-secondary">
          <input type="radio" name="agreementType" value="rent_to_own" checked={agreement === "rent_to_own"} onChange={() => setAgreement("rent_to_own")} className="mt-1" />
          <span>
            <span className="font-medium text-foreground">Rent-to-own.</span> Weekly rent is an instalment towards a
            price. The driver covers servicing.
          </span>
        </label>
      </fieldset>

      {agreement === "rent_to_own" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rtoTotalRands">Total price (R)</Label>
            <Input id="rtoTotalRands" name="rtoTotalRands" type="number" inputMode="decimal" step="0.01" min="0" value={total} onChange={(e) => setTotal(e.target.value)} disabled={disabled} placeholder="28000" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="rtoTermWeeks">Term (weeks)</Label>
            <Input id="rtoTermWeeks" name="rtoTermWeeks" type="number" inputMode="numeric" min="1" value={term} onChange={(e) => setTerm(e.target.value)} disabled={disabled} placeholder="35" />
          </div>
          {impliedWeeks ? (
            <p className="text-xs text-text-secondary sm:col-span-2">
              {formatCents(totalCents)} at {formatCents(weeklyRentCents)} a week is about {impliedWeeks} weeks
              (roughly {Math.round(impliedWeeks / 4.345)} months).
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
