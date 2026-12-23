import { ShieldAlert } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { ZoneVisit } from "@/lib/queries/tracking";

/** Dated record of the bike entering the tracker's geofences (the no-go zones). */
export function ZoneEntries({ visits, showDriver = true, showBike = false }: { visits: ZoneVisit[]; showDriver?: boolean; showBike?: boolean }) {
  return (
    <section className="rounded-xl border border-border bg-surface-raised p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-foreground">
        <ShieldAlert className="size-4 text-text-secondary" aria-hidden="true" />
        Zone entries
      </h2>
      <p className="mb-3 text-xs text-text-secondary">
        Each time the tracker reports this bike inside one of your Cartrack zones. Kept as a dated record.
      </p>
      {visits.length === 0 ? (
        <p className="text-sm text-text-secondary">None recorded.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {visits.map((v) => (
            <li key={v.id} className="py-2 text-sm">
              <p className="font-medium text-foreground">{v.geofenceName}</p>
              <p className="text-xs text-text-secondary">
                {formatDate(v.enteredAt, "EEE d MMM yyyy, HH:mm")}
                {v.exitedAt ? ` to ${formatDate(v.exitedAt, "HH:mm")}` : ""}
                {showDriver && v.driverName ? ` · ${v.driverName}` : ""}
                {showBike && v.registration ? ` · ${v.registration}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
