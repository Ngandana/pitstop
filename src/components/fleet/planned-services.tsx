"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { CalendarClock, Loader2 } from "lucide-react";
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
import { cancelPlannedService, planService } from "@/app/(app)/fleet/servicing-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { formatDate } from "@/lib/format";
import { submitKeepingValues } from "@/lib/form";

type Plan = { id: string; label: string; plannedFor: string; note: string | null };

export function PlannedServices({
  bikeId,
  plans,
  serviceTypes,
}: {
  bikeId: string;
  plans: Plan[];
  serviceTypes: { serviceTypeId: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const action = planService.bind(null, bikeId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()),
  );
  const typeId = useId();
  const dateId = useId();
  const noteId = useId();
  const fieldError = (n: string) => (state && !state.ok ? state.fieldErrors?.[n] : undefined);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  return (
    <section className="rounded-xl border border-border bg-surface-raised p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Planned services</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm">
              <CalendarClock aria-hidden="true" />
              Plan a service
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Plan a service</DialogTitle>
              <DialogDescription>
                Pick the day you intend to do it. It shows on Today and you get a reminder the day before and
                on the day. Logging the service marks the plan as done.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor={typeId}>Service</Label>
                <select
                  id={typeId}
                  name="serviceTypeId"
                  required
                  disabled={pending}
                  defaultValue={serviceTypes[0]?.serviceTypeId}
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {serviceTypes.map((t) => (
                    <option key={t.serviceTypeId} value={t.serviceTypeId}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={dateId}>On which day</Label>
                <Input id={dateId} name="plannedFor" type="date" min={today} required disabled={pending} />
                {fieldError("plannedFor") ? <p className="text-sm text-danger">{fieldError("plannedFor")}</p> : null}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={noteId}>
                  Note <span className="font-normal text-text-muted">(optional)</span>
                </Label>
                <Input id={noteId} name="note" disabled={pending} placeholder="e.g. bring it to the workshop in the morning" />
              </div>
              {state && !state.ok && !state.fieldErrors ? <p className="text-sm text-danger">{state.error}</p> : null}
              <DialogFooter>
                <Button type="submit" disabled={pending} className="h-11">
                  {pending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Saving…
                    </>
                  ) : (
                    "Save plan"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {plans.length === 0 ? (
        <p className="text-sm text-text-secondary">Nothing planned. Use this when you know you&apos;ll do it on a set day.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {p.label} &middot; {formatDate(p.plannedFor, "EEE d MMM")}
                </p>
                {p.note ? <p className="truncate text-xs text-text-secondary">{p.note}</p> : null}
              </div>
              <form action={cancelPlannedService.bind(null, bikeId)}>
                <input type="hidden" name="plannedId" value={p.id} />
                <button type="submit" className="cursor-pointer text-xs font-medium text-text-muted hover:text-danger">
                  Cancel
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
