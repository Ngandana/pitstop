"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { voidExpense } from "@/app/(app)/ledger/actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { submitKeepingValues } from "@/lib/form";

export function RemoveExpenseButton({ expenseId, label }: { expenseId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(voidExpense, null);
  const id = useId();
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Remove ${label}`}>
          <Trash2 aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove this expense</DialogTitle>
          <DialogDescription>{label}. It stops counting in the totals but stays on record with your reason.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <input type="hidden" name="expenseId" value={expenseId} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={id}>Reason</Label>
            <Input id={id} name="reason" required disabled={pending} placeholder="e.g. entered twice" />
          </div>
          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending} className="h-11">Remove</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
