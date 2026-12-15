"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { History, Loader2, Plus, X } from "lucide-react";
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
import { recordPastPayments } from "@/app/(app)/drivers/money-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { formatCents } from "@/lib/format";
import { submitKeepingValues } from "@/lib/form";

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT" },
  { value: "payshap", label: "PayShap" },
  { value: "capitec_pay", label: "Capitec Pay" },
  { value: "instant_eft", label: "Instant EFT" },
  { value: "other", label: "Other" },
];

type Row = { key: number; paidAt: string; amount: string; method: string };

let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, paidAt: "", amount: "", method: "cash" });

/** Catch-up entry for payments that were made earlier but never recorded. */
export function PastPaymentsForm({
  driverId,
  assignments,
}: {
  driverId: string;
  assignments: { id: string; bikeRegistration: string; isOpen: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const action = recordPastPayments.bind(null, driverId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const [rows, setRows] = useState<Row[]>(() => [blankRow(), blankRow(), blankRow()]);
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()),
  );
  const assignmentId = useId();

  useEffect(() => {
    if (state?.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(false);
      setRows([blankRow(), blankRow(), blankRow()]);
    }
  }, [state]);

  const filled = rows.filter((r) => r.paidAt || r.amount);
  const totalCents = filled.reduce((sum, r) => sum + Math.round((Number(r.amount) || 0) * 100), 0);
  const update = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  if (assignments.length === 0) return null;

  const payload = JSON.stringify(
    filled.map((r) => ({ paidAt: r.paidAt, amountRands: r.amount, method: r.method })),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11">
          <History className="size-4" aria-hidden="true" />
          Add past payments
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add past payments</DialogTitle>
          <DialogDescription>
            For money you were paid earlier but never recorded. Enter each payment with the day it really
            happened. They go into the history and the balance updates.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <input type="hidden" name="rows" value={payload} />

          <div className="flex flex-col gap-2">
            <Label htmlFor={assignmentId}>Bike / assignment</Label>
            <select
              id={assignmentId}
              name="assignmentId"
              required
              disabled={pending}
              defaultValue={assignments.find((a) => !a.isOpen)?.id ?? assignments[0].id}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bikeRegistration}
                  {a.isOpen ? " (current)" : " (ended)"}
                </option>
              ))}
            </select>
          </div>

          <ul className="flex flex-col gap-2">
            {rows.map((r) => (
              <li key={r.key} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Input
                  type="date"
                  aria-label="Date paid"
                  max={today}
                  value={r.paidAt}
                  onChange={(e) => update(r.key, { paidAt: e.target.value })}
                  disabled={pending}
                />
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="Amount (R)"
                  aria-label="Amount in rand"
                  value={r.amount}
                  onChange={(e) => update(r.key, { amount: e.target.value })}
                  disabled={pending}
                />
                <select
                  aria-label="Method"
                  value={r.method}
                  onChange={(e) => update(r.key, { method: e.target.value })}
                  disabled={pending}
                  className="col-span-2 h-10 rounded-lg border border-border bg-background px-2 text-sm text-foreground sm:col-span-1"
                >
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Remove this row"
                  onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== r.key) : prev))}
                  className="cursor-pointer text-text-muted hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, blankRow()])}
              className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-foreground"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add another
            </button>
            <p className="text-sm text-text-secondary">
              {filled.length} payment{filled.length === 1 ? "" : "s"} &middot; {formatCents(totalCents)}
            </p>
          </div>

          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}

          <DialogFooter>
            <Button type="submit" disabled={pending || filled.length === 0} className="h-11">
              {pending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Save payments"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
