"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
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
import { updateServiceSchedule } from "@/app/(app)/fleet/servicing-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { submitKeepingValues } from "@/lib/form";

export function ScheduleEditForm({
  scheduleId,
  bikeId,
  label,
  intervalKm,
  maxIntervalDays,
  lastServiceAt,
  lastServiceKm,
  lastServiceEstimated,
  currentKm,
}: {
  scheduleId: string;
  bikeId: string;
  label: string;
  intervalKm: number;
  maxIntervalDays: number;
  lastServiceAt: string;
  lastServiceKm: number;
  lastServiceEstimated: boolean;
  currentKm: number | null;
}) {
  const [open, setOpen] = useState(false);
  const action = updateServiceSchedule.bind(null, scheduleId, bikeId);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(action, null);
  const [lastDate, setLastDate] = useState(lastServiceAt);
  const [lastKm, setLastKm] = useState(String(lastServiceKm));
  const [estimated, setEstimated] = useState(lastServiceEstimated);
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date()),
  );
  const lastDateId = useId();
  const lastKmId = useId();
  const estId = useId();
  const intervalId = useId();
  const daysId = useId();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state?.ok) setOpen(false);
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Edit ${label} interval`}
          className="cursor-pointer text-text-muted transition-colors duration-150 hover:text-foreground"
        >
          <Pencil className="size-3.5" aria-hidden="true" />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            Changes apply to this bike only. Not sure when it was last done? Enter your best guess and tick
            &quot;estimate&quot;, and the reminders count from there.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submitKeepingValues(formAction)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={intervalId}>Interval (km)</Label>
            <Input
              id={intervalId}
              name="intervalKm"
              type="number"
              inputMode="numeric"
              defaultValue={intervalKm}
              required
              disabled={pending}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={daysId}>Max interval (days)</Label>
            <Input
              id={daysId}
              name="maxIntervalDays"
              type="number"
              inputMode="numeric"
              defaultValue={maxIntervalDays}
              required
              disabled={pending}
            />
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-sunken p-3">
            <p className="text-sm font-medium text-foreground">When was it last done?</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor={lastDateId}>Date</Label>
                <Input
                  id={lastDateId}
                  name="lastServiceAt"
                  type="date"
                  max={today}
                  value={lastDate}
                  onChange={(e) => setLastDate(e.target.value)}
                  required
                  disabled={pending}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={lastKmId}>At (km)</Label>
                <Input
                  id={lastKmId}
                  name="lastServiceKm"
                  type="number"
                  inputMode="numeric"
                  value={lastKm}
                  onChange={(e) => setLastKm(e.target.value)}
                  required
                  disabled={pending}
                />
              </div>
            </div>
            <label htmlFor={estId} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                id={estId}
                type="checkbox"
                name="lastServiceEstimated"
                checked={estimated}
                onChange={(e) => setEstimated(e.target.checked)}
                disabled={pending}
              />
              This is an estimate
            </label>
            <button
              type="button"
              onClick={() => {
                setLastDate(today);
                setLastKm(String(currentKm ?? lastServiceKm));
                setEstimated(true);
              }}
              className="cursor-pointer self-start text-xs font-medium text-foreground underline underline-offset-2"
            >
              I don&apos;t know, start counting from today
            </button>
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
