"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { CircleCheck, CircleDashed, ExternalLink, FileUp, Loader2, Trash2 } from "lucide-react";
import imageCompression from "browser-image-compression";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { removeDocument, uploadDocument } from "@/app/(app)/drivers/document-actions";
import type { FormResult } from "@/app/(app)/fleet/actions";
import { DOCUMENT_KINDS, type DocumentKind } from "@/lib/validation/documents";
import type { DriverDocumentRow } from "@/lib/queries/documents";
import { formatDate } from "@/lib/format";
import { daysUntil } from "@/lib/action-items";
import { cn } from "@/lib/utils";

function UploadDialog({ driverId, kind }: { driverId: string; kind: DocumentKind }) {
  const meta = DOCUMENT_KINDS.find((k) => k.value === kind)!;
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormResult | null, FormData>(uploadDocument, null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    if (state?.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(false);
      setFile(null);
    }
  }, [state]);

  async function choose(raw: File) {
    setClientError(null);
    if (raw.type.startsWith("image/")) {
      setBusy(true);
      try {
        const compressed = await imageCompression(raw, { maxSizeMB: 0.8, maxWidthOrHeight: 2000, useWebWorker: true, fileType: "image/jpeg" });
        setFile(new File([compressed], "document.jpg", { type: "image/jpeg" }));
      } catch {
        setClientError("Couldn't read that photo. Try another.");
      } finally {
        setBusy(false);
      }
    } else if (raw.type === "application/pdf") {
      setFile(raw);
    } else {
      setClientError("Upload a photo or a PDF.");
    }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) {
      setClientError("Choose a photo or PDF first.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    fd.set("file", file, file.name);
    startTransition(() => formAction(fd));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-9">
          <FileUp aria-hidden="true" />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{meta.label}</DialogTitle>
          <DialogDescription>Take a photo or attach a file. Photos are shrunk for you. It is kept private.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <input type="hidden" name="driverId" value={driverId} />
          <input type="hidden" name="kind" value={kind} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-file`}>File</Label>
            <Button type="button" variant="outline" className="h-11" onClick={() => inputRef.current?.click()} disabled={busy || pending}>
              {busy ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" />Preparing…</>) : file ? `Attached: ${file.name}` : "Take a photo or choose a file"}
            </Button>
            <input id={`${id}-file`} ref={inputRef} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); e.target.value = ""; }} />
          </div>
          {meta.hasExpiry ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-exp`}>Expires on <span className="font-normal text-text-muted">(optional)</span></Label>
              <Input id={`${id}-exp`} name="expiresOn" type="date" disabled={pending} />
              <p className="text-xs text-text-secondary">{kind === "licence" ? "This also sets the licence expiry that triggers the reminder." : "You get nudged before it runs out."}</p>
            </div>
          ) : null}
          {clientError ? <p className="text-sm text-danger">{clientError}</p> : null}
          {state && !state.ok ? <p className="text-sm text-danger">{state.error}</p> : null}
          <DialogFooter>
            <Button type="submit" className="h-11" disabled={pending || busy}>
              {pending ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" />Uploading…</>) : "Save document"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveButton({ documentId }: { documentId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="ghost" size="sm" className="h-9" disabled={pending} aria-label="Remove this document" onClick={() => startTransition(async () => { await removeDocument(documentId); })}>
      <Trash2 aria-hidden="true" />
    </Button>
  );
}

/** Vetting checklist: what is on file for the driver, what is missing, and what is about to expire. */
export function DriverDocuments({ driverId, documents }: { driverId: string; documents: DriverDocumentRow[] }) {
  const now = new Date();
  return (
    <section className="rounded-xl border border-border bg-surface-raised p-5">
      <h2 className="mb-1 text-sm font-semibold text-foreground">Documents</h2>
      <p className="mb-3 text-xs text-text-secondary">Everything you check before handing over a bike, kept in one private place.</p>
      <ul className="flex flex-col divide-y divide-border">
        {DOCUMENT_KINDS.map((k) => {
          const docs = documents.filter((d) => d.kind === k.value);
          const latest = docs[0];
          const days = latest?.expiresOn ? daysUntil(new Date(`${latest.expiresOn}T00:00:00Z`), now) : null;
          const expired = days !== null && days < 0;
          const soon = days !== null && days >= 0 && days <= 60;
          return (
            <li key={k.value} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="flex items-start gap-2">
                {latest ? (
                  <CircleCheck className={cn("mt-0.5 size-4", expired ? "text-danger" : soon ? "text-warning" : "text-success")} aria-hidden="true" />
                ) : (
                  <CircleDashed className="mt-0.5 size-4 text-text-muted" aria-hidden="true" />
                )}
                <div>
                  <p className="text-sm font-medium text-foreground">{k.label}</p>
                  <p className="text-xs text-text-secondary">
                    {latest
                      ? `On file since ${formatDate(latest.createdAt)}${latest.expiresOn ? ` · ${expired ? "EXPIRED" : "expires"} ${formatDate(latest.expiresOn)}` : ""}${soon ? " (soon)" : ""}`
                      : "Missing"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {latest?.url ? (
                  <Button asChild variant="ghost" size="sm" className="h-9">
                    <a href={latest.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />View</a>
                  </Button>
                ) : null}
                <UploadDialog driverId={driverId} kind={k.value} />
                {latest ? <RemoveButton documentId={latest.id} /> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
