"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { settleDriverBalance } from "@/app/(app)/drivers/money-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { formatCents } from "@/lib/format";
import { submitKeepingValues } from "@/lib/form";

/** Writes off whatever is still unpaid, with a reason. Payments and charge amounts are never touched. */
export function SettleBalanceForm({ driverId, balanceCents }: { driverId: string; balanceCents: number }) {
  const [open, setOpen] = useState(false);
  const action = settleDriverBalance.bind(null, driverId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const reasonId = useId();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  if (balanceCents <= 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11">
          Write off balance
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Write off {formatCents(balanceCents)}</DialogTitle>
          <DialogDescription>
            Use this when you and the driver have settled up, or the rest won&apos;t be collected. The unpaid
            amount is waived on the oldest unpaid weeks, with your reason. Nothing is deleted: payments and
            the original charges stay in the history.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={reasonId}>Reason</Label>
            <Textarea
              id={reasonId}
              name="reason"
              required
              disabled={pending}
              rows={3}
              placeholder="e.g. paid cash that was never recorded, settled in full"
            />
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
                "Write off"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
