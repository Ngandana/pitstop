import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, drivers } from "@/db/schema";
import { getCurrentOrg } from "@/lib/queries/org";
import { formatCents, formatDate } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { PrintButton } from "@/components/assignments/print-button";

export const dynamic = "force-dynamic";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-neutral-300 py-1.5 text-sm">
      <dt className="w-48 shrink-0 font-medium">{label}</dt>
      <dd className="flex-1">{children}</dd>
    </div>
  );
}

/**
 * A printable agreement filled from the handover record. Use the browser's
 * "Save as PDF" to keep a copy. It is a working template: have a lawyer review
 * it before relying on it, and fill in the blanks by hand.
 */
export default async function ContractPage({ params }: PageProps<"/contracts/[id]">) {
  const { id } = await params;
  const org = await getCurrentOrg();
  const a = await db.query.assignments.findFirst({
    where: and(eq(assignments.id, id), eq(assignments.orgId, org.id)),
  });
  if (!a) notFound();
  const [bike, driver] = await Promise.all([
    db.query.bikes.findFirst({ where: and(eq(bikes.id, a.bikeId), eq(bikes.orgId, org.id)) }),
    db.query.drivers.findFirst({ where: and(eq(drivers.id, a.driverId), eq(drivers.orgId, org.id)) }),
  ]);
  if (!bike || !driver) notFound();

  const rto = a.agreementType === "rent_to_own";
  const blank = "______________________";

  return (
    <div className="min-h-dvh bg-white text-black">
      <div className="mx-auto max-w-3xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
          <p className="text-sm text-neutral-600">
            Draft agreement filled from the handover record. Have it checked by a lawyer before you rely on it.
          </p>
          <PrintButton />
        </div>

        <h1 className="text-2xl font-bold">{rto ? "Rent-to-own agreement" : "Motorcycle rental agreement"}</h1>
        <p className="mt-1 text-sm text-neutral-600">Made on {formatDate(a.startedAt)}</p>

        <h2 className="mt-6 text-lg font-semibold">1. The parties</h2>
        <dl>
          <Line label="Owner">{org.name}</Line>
          <Line label="Driver">{driver.fullName}</Line>
          <Line label="Driver ID / passport no.">{blank}</Line>
          <Line label="Driver address">{blank}</Line>
          <Line label="Driver WhatsApp">{formatPhone(driver.phoneE164)}</Line>
          <Line label="Driver licence no.">{driver.licenceNumber ?? blank}</Line>
        </dl>

        <h2 className="mt-6 text-lg font-semibold">2. The motorcycle</h2>
        <dl>
          <Line label="Make and model">{bike.make} {bike.model}{bike.year ? ` (${bike.year})` : ""}</Line>
          <Line label="Registration">{bike.registration}</Line>
          <Line label="Colour">{bike.colour ?? "-"}</Line>
          <Line label="VIN">{bike.vin ?? "-"}</Line>
          <Line label="Odometer at handover">{a.startOdometerKm.toLocaleString("en-ZA")} km</Line>
        </dl>

        <h2 className="mt-6 text-lg font-semibold">3. Money</h2>
        <dl>
          <Line label={rto ? "Weekly instalment" : "Weekly rent"}>{formatCents(a.weeklyRentCents)}, due every {DAYS[a.rentDueWeekday]}</Line>
          <Line label="Deposit">{formatCents(a.depositCents)}. The deposit is held separately and does not count as rent or instalments paid.</Line>
          <Line label="First week">
            {a.billingMode === "whole_weeks"
              ? `Rent starts on the first ${DAYS[a.rentDueWeekday]} on or after the handover. Nothing is charged for the days before it.`
              : `Charged pro rata from the handover day (weekly amount divided by 7 for each day) until the first ${DAYS[a.rentDueWeekday]}.`}
          </Line>
          {rto ? (
            <>
              <Line label="Total price">{a.rtoTotalCents ? formatCents(a.rtoTotalCents) : blank}</Line>
              <Line label="Term">{a.rtoTermWeeks ? `${a.rtoTermWeeks} weeks` : blank}</Line>
            </>
          ) : null}
        </dl>

        <h2 className="mt-6 text-lg font-semibold">4. Terms</h2>
        <ol className="mt-1 list-decimal space-y-2 pl-6 text-sm">
          {rto ? (
            <li>Ownership of the motorcycle passes to the Driver only when the total price has been paid in full. Until then it remains the property of the Owner.</li>
          ) : (
            <li>The motorcycle remains the property of the Owner at all times. Rent is payable until the motorcycle is returned.</li>
          )}
          <li>
            Servicing and parts: {rto ? "the Driver books and pays for all servicing and parts, and gives the Owner the slip." : "the Owner arranges and pays for scheduled servicing. The Driver brings the motorcycle in when asked."}
          </li>
          <li>If the Driver is two weeks or more behind with {rto ? "instalments" : "rent"}, the Owner may take the motorcycle back.</li>
          <li>
            The motorcycle has no insurance. If it is lost or damaged through the Driver&apos;s negligence, including being taken into
            the restricted areas listed by the Owner, the Driver pays extra weekly amounts of {blank} until the loss is covered.
          </li>
          <li>
            The motorcycle is tracked by GPS. The Driver agrees to this{driver.trackingConsentAt ? ` (consent recorded ${formatDate(driver.trackingConsentAt)})` : ""}, and that the Owner may use the location history to show where the motorcycle was.
          </li>
          <li>The Driver keeps a valid licence, rides lawfully, and does not lend or sublet the motorcycle.</li>
          <li>The Driver returns the motorcycle in the condition shown in the handover photos, apart from normal wear.</li>
        </ol>

        <div className="mt-10 grid grid-cols-2 gap-10 text-sm">
          <div>
            <p className="border-t border-black pt-1">Owner: {org.name}</p>
            <p className="mt-6 border-t border-black pt-1">Date</p>
          </div>
          <div>
            <p className="border-t border-black pt-1">Driver: {driver.fullName}</p>
            <p className="mt-6 border-t border-black pt-1">Date</p>
          </div>
        </div>
      </div>
    </div>
  );
}
