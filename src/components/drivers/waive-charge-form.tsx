"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { waiveRentCharge } from "@/app/(app)/drivers/money-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { formatCents } from "@/lib/format";
import { submitKeepingValues } from "@/lib/form";

export function WaiveChargeForm({
  chargeId,
  driverId,
  amountCents,
  currentlyWaivedCents,
}: {
  chargeId: string;
  driverId: string;
  amountCents: number;
  currentlyWaivedCents: number;
}) {
  const [open, setOpen] = useState(false);
  const action = waiveRentCharge.bind(null, driverId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const amountId = useId();
  const reasonId = useId();
  const netCents = amountCents - currentlyWaivedCents;
  const [agreed, setAgreed] = useState((netCents / 100).toFixed(2));
  const agreedCents = Math.round(Number(agreed) * 100);
  const waivedCents = amountCents - agreedCents;
  const invalid = !Number.isFinite(agreedCents) || agreed === "" || agreedCents < 0 || waivedCents < 0;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="cursor-pointer text-xs font-medium text-text-muted underline-offset-2 transition-colors duration-150 hover:text-foreground hover:underline"
        >
          Adjust
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust this charge</DialogTitle>
          <DialogDescription>
            The app worked out {formatCents(amountCents)} for this period. Enter what you and the driver
            actually agreed. The difference is recorded as a waiver with your reason, and the original
            figure is kept.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <input type="hidden" name="chargeId" value={chargeId} />

          <div className="flex flex-col gap-2">
            <Label htmlFor={amountId}>Amount agreed for this period (R)</Label>
            <Input
              id={amountId}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              max={amountCents / 100}
              value={agreed}
              onChange={(e) => setAgreed(e.target.value)}
              required
              disabled={pending}
            />
            <input type="hidden" name="waivedRands" value={invalid ? "" : (waivedCents / 100).toFixed(2)} />
            <p className="text-xs text-text-secondary">
              {invalid
                ? `Enter an amount from R 0,00 up to ${formatCents(amountCents)}.`
                : waivedCents === 0
                  ? "No change from the calculated amount."
                  : `${formatCents(waivedCents)} will be waived.`}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={reasonId}>Reason</Label>
            <Textarea id={reasonId} name="waiveReason" required disabled={pending} rows={2} defaultValue={currentlyWaivedCents === 0 ? "Agreed with driver" : undefined} />
          </div>

          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}

          <DialogFooter>
            <Button type="submit" disabled={pending} className="h-11">
              {pending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Save"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
