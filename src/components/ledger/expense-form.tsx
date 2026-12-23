"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addExpense } from "@/app/(app)/ledger/actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { EXPENSE_CATEGORIES } from "@/lib/validation/expenses";
import { submitKeepingValues } from "@/lib/form";

/** Adds a cost to a bike (or the whole fleet): tracker subscription, tyres, repairs, the box. */
export function ExpenseForm({ bikes }: { bikes: { id: string; registration: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(addExpense, null);
  const id = useId();
  const [today] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  const err = (k: string) => (state && !state.ok ? state.fieldErrors?.[k] : undefined);
  const select = "h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="h-11">
          <Plus className="size-4" aria-hidden="true" />
          Add expense
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an expense</DialogTitle>
          <DialogDescription>Money that went out and isn&apos;t a logged service. It counts against the bike&apos;s net and its cost per km.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-bike`}>For</Label>
            <select id={`${id}-bike`} name="bikeId" defaultValue="" disabled={pending} className={select}>
              <option value="">The whole fleet</option>
              {bikes.map((b) => (
                <option key={b.id} value={b.id}>{b.registration}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-cat`}>Category</Label>
            <Input id={`${id}-cat`} name="category" list={`${id}-cats`} required disabled={pending} placeholder="Pick one or type your own" />
            <datalist id={`${id}-cats`}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {err("category") ? <p className="text-xs text-danger">{err("category")}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-amt`}>Amount (R)</Label>
              <Input id={`${id}-amt`} name="amountRands" type="number" inputMode="decimal" step="0.01" required disabled={pending} />
              {err("amountRands") ? <p className="text-xs text-danger">{err("amountRands")}</p> : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-date`}>Date</Label>
              <Input id={`${id}-date`} name="incurredOn" type="date" required max={today} defaultValue={today} disabled={pending} />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-note`}>Note <span className="font-normal text-text-muted">(optional)</span></Label>
            <Input id={`${id}-note`} name="note" disabled={pending} />
          </div>
          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending} className="h-11">
              {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" />Saving…</>) : "Save expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
