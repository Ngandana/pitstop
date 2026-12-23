"use client";

import { useTransition } from "react";
import { BellOff, MessageCircle, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markCardSent, snoozeCard, unsnoozeCard } from "@/app/(app)/today-actions";

/** Opens WhatsApp with the message ready, and remembers that this card was chased. */
export function SendWhatsApp({ cardKey, href, label = "Send on WhatsApp" }: { cardKey: string; href: string; label?: string }) {
  const [, startTransition] = useTransition();
  return (
    <Button asChild variant="outline" size="sm" className="h-9">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => startTransition(async () => { await markCardSent(cardKey); })}
      >
        <MessageCircle aria-hidden="true" />
        {label}
      </a>
    </Button>
  );
}

/** Hides a card for a while. "Until pay day" ends on the driver's own pay day. */
export function SnoozeMenu({ cardKey, payDayName }: { cardKey: string; payDayName: string | null }) {
  const [pending, startTransition] = useTransition();
  const choose = (choice: "payday" | "3d" | "7d") => startTransition(async () => { await snoozeCard(cardKey, choice); });
  return (
    <details className="relative">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-border px-2.5 text-[0.8rem] font-medium text-text-secondary transition-colors hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
        <BellOff className="size-3.5" aria-hidden="true" />
        {pending ? "Snoozing…" : "Snooze"}
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex w-48 flex-col rounded-lg border border-border bg-surface-raised p-1 shadow-lg">
        {payDayName ? (
          <button type="button" onClick={() => choose("payday")} className="rounded-md px-3 py-2 text-left text-sm hover:bg-muted">
            Until next {payDayName}
            <span className="block text-xs text-text-secondary">their pay day</span>
          </button>
        ) : null}
        <button type="button" onClick={() => choose("3d")} className="rounded-md px-3 py-2 text-left text-sm hover:bg-muted">3 days</button>
        <button type="button" onClick={() => choose("7d")} className="rounded-md px-3 py-2 text-left text-sm hover:bg-muted">1 week</button>
      </div>
    </details>
  );
}

export function UnsnoozeButton({ cardKey }: { cardKey: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="ghost" size="sm" className="h-9" disabled={pending} onClick={() => startTransition(async () => { await unsnoozeCard(cardKey); })}>
      <Undo2 aria-hidden="true" />
      Show again
    </Button>
  );
}
