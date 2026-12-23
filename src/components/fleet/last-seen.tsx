"use client";

import { useState, useTransition } from "react";
import { MapPin, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refreshBikePosition } from "@/app/(app)/fleet/tracking-actions";

/** "Last seen Mitchells Plain, 21:16, 20 Dec" with a link to the map and a refresh button. */
export function LastSeen({
  bikeId,
  canRefresh,
  position,
}: {
  bikeId: string;
  canRefresh: boolean;
  position: { latitude: number; longitude: number; description: string | null; ignition: boolean | null; whenText: string } | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-sunken p-3">
      <div className="flex items-start gap-2">
        <MapPin className="mt-0.5 size-4 shrink-0 text-text-secondary" aria-hidden="true" />
        {position ? (
          <p className="text-sm text-foreground">
            Last seen {position.description ? <strong>{position.description}</strong> : "at these coordinates"}, {position.whenText}
            {position.ignition === null ? "" : position.ignition ? " (engine on)" : " (engine off)"}
            {" · "}
            <a
              className="font-medium underline underline-offset-2"
              href={`https://www.google.com/maps?q=${position.latitude},${position.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open map
            </a>
          </p>
        ) : (
          <p className="text-sm text-text-secondary">No position yet. The tracker is checked every night.</p>
        )}
      </div>
      {canRefresh ? (
        <div className="flex flex-col items-end gap-1">
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const r = await refreshBikePosition(bikeId);
                if (!r.ok) setError(r.error);
              })
            }
          >
            <RefreshCw className={pending ? "animate-spin" : ""} aria-hidden="true" />
            {pending ? "Checking…" : "Find it now"}
          </Button>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
