"use client";

import { useActionState, useEffect, useId, useState, useTransition } from "react";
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
import { closeDriverAccount, reopenDriverAccount } from "@/app/(app)/drivers/account-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { formatCents } from "@/lib/format";
import { submitKeepingValues } from "@/lib/form";

/** Closes (or reopens) a driver's account. History stays; they leave the live lists. */
export function CloseAccountForm({
  driverId,
  balanceCents,
  hasBike,
  closedKind,
}: {
  driverId: string;
  balanceCents: number;
  hasBike: boolean;
  closedKind: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"closed" | "written_off">(balanceCents > 0 ? "written_off" : "closed");
  const action = closeDriverAccount.bind(null, driverId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const [reopening, startReopen] = useTransition();
  const noteId = useId();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  if (closedKind) {
    return (
      <Button variant="outline" className="h-11" disabled={reopening} onClick={() => startReopen(async () => { await reopenDriverAccount(driverId); })}>
        {reopening ? "Reopening…" : "Reopen account"}
      </Button>
    );
  }
  if (hasBike) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11">
          Close account
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close this account</DialogTitle>
          <DialogDescription>
            They leave Today, the weekly report and the live driver list. Every charge, payment and note stays
            on record, and you can reopen the account later.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-foreground">How is it ending?</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="kind" value="closed" checked={kind === "closed"} onChange={() => setKind("closed")} className="mt-1" />
              <span>Settled: nothing more is owed{balanceCents > 0 ? ` (they still owe ${formatCents(balanceCents)}, so pick the other option or record a payment first)` : ""}</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="kind" value="written_off" checked={kind === "written_off"} onChange={() => setKind("written_off")} className="mt-1" />
              <span>Write off the rest{balanceCents > 0 ? ` (${formatCents(balanceCents)} is given up on)` : ""}</span>
            </label>
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor={noteId}>Note</Label>
            <Textarea id={noteId} name="note" required rows={3} disabled={pending} placeholder="e.g. returned the bike on 21 Nov, unreachable since" />
          </div>
          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending} className="h-11">
              {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" />Saving…</>) : "Close account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
