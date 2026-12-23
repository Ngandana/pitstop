"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Camera, Loader2, Plus } from "lucide-react";
import imageCompression from "browser-image-compression";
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
import { formatCents } from "@/lib/format";
import { recordPayment } from "@/app/(app)/drivers/money-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";

const METHODS: { value: string; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT" },
  { value: "payshap", label: "PayShap" },
  { value: "capitec_pay", label: "Capitec Pay" },
  { value: "instant_eft", label: "Instant EFT" },
  { value: "other", label: "Other" },
];

function todaySAST(): string {
  const sast = new Date(Date.now() + 2 * 60 * 60 * 1000);
  return sast.toISOString().slice(0, 10);
}

export function PaymentForm({
  driverId,
  balanceCents,
  assignments,
  initialAmountCents,
  initialKind = "rent",
  quickAmounts = [],
  triggerLabel = "Record payment",
  triggerVariant = "default",
}: {
  driverId: string;
  /** Prefill the amount (e.g. the weekly rent) when opened from a Today card. */
  initialAmountCents?: number;
  initialKind?: "rent" | "deposit";
  /** One-tap amounts shown under the amount field, e.g. weekly rent, full balance. */
  quickAmounts?: { label: string; cents: number }[];
  triggerLabel?: string;
  triggerVariant?: "default" | "outline";
  /** Current rent balance, so the form can say how this payment compares. */
  balanceCents: number;
  assignments: { id: string; bikeRegistration: string; isOpen: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<FormResult | null>(null);
  const [proof, setProof] = useState<File | null>(null);
  const [compressing, setCompressing] = useState(false);
  const initialAmount = initialAmountCents ? String(initialAmountCents / 100) : "";
  const [amount, setAmount] = useState(initialAmount);
  const [kind, setKind] = useState<"rent" | "deposit">(initialKind);
  const [shortfall, setShortfall] = useState<"owing" | "writeoff">("owing");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const amountCents = Math.round(Number(amount) * 100) || 0;
  const diffCents = kind === "rent" && amountCents > 0 ? balanceCents - amountCents : 0;

  const amountId = useId();
  const methodId = useId();
  const kindId = useId();
  const referenceId = useId();
  const paidAtId = useId();
  const assignmentId = useId();

  async function handlePhotoSelect(rawFile: File) {
    setCompressing(true);
    try {
      const compressed = await imageCompression(rawFile, {
        maxSizeMB: 0.3,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
        fileType: "image/jpeg",
      });
      setProof(compressed);
    } finally {
      setCompressing(false);
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (proof) formData.set("proof", proof, "proof.jpg");

    startTransition(async () => {
      const outcome = await recordPayment(formData);
      setResult(outcome);
      if (outcome.ok) {
        setAmount(initialAmount);
        setKind(initialKind);
        setShortfall("owing");
        setOpen(false);
        setProof(null);
      }
    });
  }

  if (assignments.length === 0) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} className="h-11">
          <Plus className="size-4" aria-hidden="true" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>Enter what was actually paid and when. Any amount is fine; nothing here is blocked.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <input type="hidden" name="driverId" value={driverId} />

          <div className="flex flex-col gap-2">
            <Label htmlFor={assignmentId}>Bike / assignment</Label>
            <select
              id={assignmentId}
              name="assignmentId"
              required
              disabled={pending}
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

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={amountId}>Amount (R)</Label>
              <Input
                id={amountId}
                name="amountRands"
                type="number"
                inputMode="decimal"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={pending}
              />
              {quickAmounts.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {quickAmounts.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => setAmount(String(q.cents / 100))}
                      className="rounded-md border border-border px-2 py-1 text-xs text-text-secondary transition-colors hover:border-accent/50 hover:text-foreground"
                    >
                      {q.label} {formatCents(q.cents)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={methodId}>Method</Label>
              <select
                id={methodId}
                name="method"
                required
                disabled={pending}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={kindId}>This payment is for</Label>
            <select
              id={kindId}
              name="kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as "rent" | "deposit")}
              disabled={pending}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="rent">Rent</option>
              <option value="deposit">Deposit (kept separate from rent)</option>
            </select>
          </div>

          {kind === "rent" && amountCents > 0 ? (
            <div className="rounded-lg border border-border bg-surface-sunken px-3 py-2.5 text-sm">
              {balanceCents <= 0 ? (
                <p className="text-text-secondary">
                  Nothing is owed right now, so this will sit as credit towards the next rent.
                </p>
              ) : diffCents > 0 ? (
                <fieldset className="flex flex-col gap-2" disabled={pending}>
                  <legend className="mb-1 text-foreground">
                    Owed {formatCents(balanceCents)}, paying {formatCents(amountCents)}. What about the
                    remaining {formatCents(diffCents)}?
                  </legend>
                  <label className="flex cursor-pointer items-center gap-2 text-text-secondary">
                    <input
                      type="radio"
                      name="shortfall"
                      value="owing"
                      checked={shortfall === "owing"}
                      onChange={() => setShortfall("owing")}
                    />
                    He still owes it
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-text-secondary">
                    <input
                      type="radio"
                      name="shortfall"
                      value="writeoff"
                      checked={shortfall === "writeoff"}
                      onChange={() => setShortfall("writeoff")}
                    />
                    We agreed it, write the {formatCents(diffCents)} off
                  </label>
                </fieldset>
              ) : diffCents < 0 ? (
                <p className="text-text-secondary">
                  That&apos;s {formatCents(-diffCents)} more than owed. The extra stays as credit.
                </p>
              ) : (
                <p className="text-text-secondary">That clears the balance exactly.</p>
              )}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={referenceId}>
                Reference <span className="font-normal text-text-muted">(optional)</span>
              </Label>
              <Input id={referenceId} name="reference" disabled={pending} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={paidAtId}>Date</Label>
              <Input id={paidAtId} name="paidAt" type="date" defaultValue={todaySAST()} max={todaySAST()} required disabled={pending} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>
              Proof of payment <span className="font-normal text-text-muted">(optional)</span>
            </Label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={pending || compressing}
              className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border text-sm text-text-secondary transition-colors duration-150 hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {compressing ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Compressing…
                </>
              ) : proof ? (
                "Photo attached — tap to replace"
              ) : (
                <>
                  <Camera className="size-4" aria-hidden="true" />
                  Attach a screenshot or photo
                </>
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePhotoSelect(file);
                e.target.value = "";
              }}
            />
          </div>

          {result && !result.ok ? <p className="text-sm text-danger">{result.error}</p> : null}

          <DialogFooter>
            <Button type="submit" disabled={pending || compressing} className="h-11">
              {pending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Record payment"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
