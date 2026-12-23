"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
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
import { editAssignment } from "@/app/(app)/assignments/actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { submitKeepingValues } from "@/lib/form";
import { AgreementFields, type AgreementType, type BillingMode } from "./agreement-fields";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Fix a handover after the fact: date, rent, pay day, deposit, billing, agreement.
 * Rent charges that no longer apply are waived (never deleted) and the right ones added.
 */
export function EditAssignmentForm({
  assignmentId,
  startDate,
  weeklyRentCents,
  depositCents,
  rentDueWeekday,
  billingMode: initialBilling,
  agreementType,
  rtoTotalCents,
  rtoTermWeeks,
  notes,
}: {
  assignmentId: string;
  startDate: string;
  weeklyRentCents: number;
  depositCents: number;
  rentDueWeekday: number;
  billingMode: BillingMode;
  agreementType: AgreementType;
  rtoTotalCents: number | null;
  rtoTermWeeks: number | null;
  notes: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(editAssignment, null);
  const [billing, setBilling] = useState<BillingMode>(initialBilling);
  const [weekly, setWeekly] = useState(String(weeklyRentCents / 100));
  const id = useId();
  const [today] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  const field = (name: string) => (state && !state.ok ? state.fieldErrors?.[name] : undefined);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11">
          <Pencil className="size-4" aria-hidden="true" />
          Edit handover
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit handover</DialogTitle>
          <DialogDescription>
            Use this when the date, rent, pay day or deposit was entered wrong. Nothing is deleted: rent weeks that
            no longer apply are waived with a note, and the right ones are added.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <input type="hidden" name="assignmentId" value={assignmentId} />
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-start`}>Handover date</Label>
              <Input id={`${id}-start`} name="startDate" type="date" required max={today} defaultValue={startDate} disabled={pending} />
              {field("startDate") ? <p className="text-xs text-danger">{field("startDate")}</p> : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-day`}>Pay day</Label>
              <select
                id={`${id}-day`}
                name="rentDueWeekday"
                defaultValue={rentDueWeekday}
                disabled={pending}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {WEEKDAYS.map((w, i) => (
                  <option key={w} value={i}>{w}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-rent`}>Weekly rent (R)</Label>
              <Input id={`${id}-rent`} name="weeklyRentRands" type="number" inputMode="decimal" step="0.01" required value={weekly} onChange={(e) => setWeekly(e.target.value)} disabled={pending} />
              {field("weeklyRentRands") ? <p className="text-xs text-danger">{field("weeklyRentRands")}</p> : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-dep`}>Deposit agreed (R)</Label>
              <Input id={`${id}-dep`} name="depositRands" type="number" inputMode="decimal" step="0.01" defaultValue={depositCents / 100} disabled={pending} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-first`}>
              Agreed rent for the first period (R) <span className="font-normal text-text-muted">(optional)</span>
            </Label>
            <Input id={`${id}-first`} name="firstRentRands" type="number" inputMode="decimal" step="0.01" min="0" placeholder="Leave blank to calculate" disabled={pending} className="sm:max-w-xs" />
            <p className="text-xs text-text-secondary">Only used when the first week is re-worked because the date, pay day, rent or billing changed.</p>
          </div>

          <AgreementFields
            billingMode={billing}
            onBillingModeChange={setBilling}
            defaultAgreementType={agreementType}
            defaultTotalRands={rtoTotalCents !== null ? rtoTotalCents / 100 : null}
            defaultTermWeeks={rtoTermWeeks}
            weeklyRentCents={Math.round(Number(weekly) * 100) || 0}
            disabled={pending}
          />

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-notes`}>Notes</Label>
            <Textarea id={`${id}-notes`} name="notes" rows={2} defaultValue={notes ?? ""} disabled={pending} />
          </div>

          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending} className="h-11">
              {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" />Saving…</>) : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
