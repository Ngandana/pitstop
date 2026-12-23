import Link from "next/link";
import { Plus } from "lucide-react";
import { listDrivers } from "@/lib/queries/drivers";
import { getCurrentOrg } from "@/lib/queries/org";
import { DriverList } from "@/components/drivers/driver-list";

export const dynamic = "force-dynamic";

export default async function DriversPage() {
  const org = await getCurrentOrg();
  const drivers = await listDrivers(org.id);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-hero text-foreground">Drivers</h1>
        <Link
          href="/drivers/new"
          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors duration-150 hover:bg-accent/90"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add driver
        </Link>
      </header>

      <DriverList drivers={drivers.filter((d) => !d.closedKind)} />

      {drivers.some((d) => d.closedKind) ? (
        <details className="rounded-xl border border-border bg-surface-raised p-4">
          <summary className="cursor-pointer text-sm font-semibold text-foreground">
            Closed accounts ({drivers.filter((d) => d.closedKind).length})
          </summary>
          <ul className="mt-3 divide-y divide-border">
            {drivers
              .filter((d) => d.closedKind)
              .map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={`/drivers/${d.id}`} className="font-medium text-foreground hover:underline">
                    {d.fullName}
                  </Link>
                  <span className="text-xs text-text-secondary">
                    {d.closedKind === "written_off" ? "Written off" : "Settled"}
                  </span>
                </li>
              ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
