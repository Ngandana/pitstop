import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, payments, rentCharges, services } from "@/db/schema";
import { calculateArrears, calculateBalance, calculateWeeksBehind, type ChargeLike } from "@/lib/money/balance";

export type DriverMoneySummary = {
  balanceCents: number;
  daysInArrears: number;
  weeksBehind: number;
  charges: (ChargeLike & { id: string; assignmentId: string; waiveReason: string | null })[];
  /** Deposit payments (not part of the rent balance), non-voided. */
  depositReceivedCents: number;
  payments: {
    id: string;
    kind: "rent" | "deposit";
    amountCents: number;
    method: string;
    reference: string | null;
    paidAt: Date;
    voidedAt: Date | null;
    voidReason: string | null;
    proofStorageKey: string | null;
  }[];
};

export async function getDriverMoneySummary(driverId: string): Promise<DriverMoneySummary> {
  const [chargeRows, paymentRows] = await Promise.all([
    db
      .select({
        id: rentCharges.id,
        assignmentId: rentCharges.assignmentId,
        periodStart: rentCharges.periodStart,
        periodEnd: rentCharges.periodEnd,
        amountCents: rentCharges.amountCents,
        waivedCents: rentCharges.waivedCents,
        waiveReason: rentCharges.waiveReason,
      })
      .from(rentCharges)
      .where(eq(rentCharges.driverId, driverId))
      .orderBy(desc(rentCharges.periodStart)),
    db
      .select({
        id: payments.id,
        amountCents: payments.amountCents,
        method: payments.method,
        kind: payments.kind,
        reference: payments.reference,
        paidAt: payments.paidAt,
        voidedAt: payments.voidedAt,
        voidReason: payments.voidReason,
        proofStorageKey: payments.proofStorageKey,
      })
      .from(payments)
      .where(eq(payments.driverId, driverId))
      .orderBy(desc(payments.paidAt)),
  ]);

  const nonVoided = paymentRows.filter((p) => p.voidedAt === null);
  const rentPayments = nonVoided.filter((p) => p.kind === "rent");
  const depositReceivedCents = nonVoided
    .filter((p) => p.kind === "deposit")
    .reduce((sum, p) => sum + p.amountCents, 0);
  const balanceCents = calculateBalance(chargeRows, rentPayments);
  const totalPaidCents = rentPayments.reduce((sum, p) => sum + p.amountCents, 0);
  const asOf = new Date().toISOString().slice(0, 10);
  const { daysInArrears } = calculateArrears({ charges: chargeRows, totalPaidCents, asOf });

  const weeksBehind = calculateWeeksBehind({ charges: chargeRows, totalPaidCents, asOf });
  return { balanceCents, daysInArrears, weeksBehind, depositReceivedCents, charges: chargeRows, payments: paymentRows };
}

export type DriverBalanceInfo = {
  balanceCents: number;
  daysInArrears: number;
  /** Fully elapsed rent periods still unpaid — two or more is the repossession trigger. */
  weeksBehind: number;
  /** Deposit agreed on open assignments minus deposit received, once a rent period has ended. 0 if none is outstanding. */
  depositOutstandingCents: number;
};

/**
 * Balances for every driver in the org, from two bulk queries (no per-driver
 * loop). Same rules as getDriverMoneySummary: non-voided rent payments only,
 * waived amounts excluded.
 */
export async function getDriverBalances(orgId: string): Promise<Map<string, DriverBalanceInfo>> {
  const [driverRows, chargeRows, paymentRows, openAssignments] = await Promise.all([
    db.query.drivers.findMany({
      where: (d, { and, eq, isNull }) => and(eq(d.orgId, orgId), isNull(d.deletedAt)),
      columns: { id: true },
    }),
    db
      .select({
        driverId: rentCharges.driverId,
        assignmentId: rentCharges.assignmentId,
        periodStart: rentCharges.periodStart,
        periodEnd: rentCharges.periodEnd,
        amountCents: rentCharges.amountCents,
        waivedCents: rentCharges.waivedCents,
      })
      .from(rentCharges)
      .where(eq(rentCharges.orgId, orgId)),
    db
      .select({
        driverId: payments.driverId,
        assignmentId: payments.assignmentId,
        amountCents: payments.amountCents,
        kind: payments.kind,
      })
      .from(payments)
      .where(and(eq(payments.orgId, orgId), isNull(payments.voidedAt))),
    db
      .select({ id: assignments.id, driverId: assignments.driverId, depositCents: assignments.depositCents })
      .from(assignments)
      .where(and(eq(assignments.orgId, orgId), isNull(assignments.endedAt))),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const result = new Map<string, DriverBalanceInfo>();

  for (const { id } of driverRows) {
    const charges = chargeRows.filter((c) => c.driverId === id);
    const driverPayments = paymentRows.filter((p) => p.driverId === id);
    const rentPaid = driverPayments.filter((p) => p.kind === "rent");
    const totalPaidCents = rentPaid.reduce((s, p) => s + p.amountCents, 0);

    let depositOutstandingCents = 0;
    for (const a of openAssignments.filter((x) => x.driverId === id)) {
      const periodHasEnded = charges.some((c) => c.assignmentId === a.id && c.periodEnd < today);
      if (!periodHasEnded) continue;
      const received = driverPayments
        .filter((p) => p.kind === "deposit" && p.assignmentId === a.id)
        .reduce((s, p) => s + p.amountCents, 0);
      depositOutstandingCents += Math.max(a.depositCents - received, 0);
    }

    result.set(id, {
      balanceCents: calculateBalance(charges, rentPaid),
      daysInArrears: calculateArrears({ charges, totalPaidCents, asOf: today }).daysInArrears,
      weeksBehind: calculateWeeksBehind({ charges, totalPaidCents, asOf: today }),
      depositOutstandingCents,
    });
  }
  return result;
}

export type LedgerRow = {
  bikeId: string;
  registration: string;
  chargedCents: number;
  collectedCents: number;
  maintenanceCents: number;
  netCents: number;
};

/**
 * §7's /ledger screen: rent charged vs collected vs maintenance spend,
 * net per bike, for one calendar month. rent_charges/payments/services
 * don't carry bike_id directly (charges/payments key off assignment_id),
 * so this joins through assignments — fetched and aggregated in JS
 * rather than via SQL date_trunc, consistent with this codebase's
 * small-fleet-sized-data approach elsewhere.
 */
export async function getLedgerForMonth(orgId: string, monthStart: string, monthEnd: string): Promise<LedgerRow[]> {
  const [chargeRows, paymentRows, serviceRows, bikeRows] = await Promise.all([
    db
      .select({ bikeId: assignments.bikeId, amountCents: rentCharges.amountCents, waivedCents: rentCharges.waivedCents, periodStart: rentCharges.periodStart })
      .from(rentCharges)
      .innerJoin(assignments, eq(assignments.id, rentCharges.assignmentId))
      .where(eq(rentCharges.orgId, orgId)),
    db
      .select({ bikeId: assignments.bikeId, amountCents: payments.amountCents, paidAt: payments.paidAt, voidedAt: payments.voidedAt, kind: payments.kind })
      .from(payments)
      .innerJoin(assignments, eq(assignments.id, payments.assignmentId))
      .where(eq(payments.orgId, orgId)),
    db
      .select({ bikeId: services.bikeId, costCents: services.costCents, performedAt: services.performedAt })
      .from(services)
      .where(eq(services.orgId, orgId)),
    db.query.bikes.findMany({ where: eq(bikes.orgId, orgId) }),
  ]);

  const byBike = new Map<string, LedgerRow>();
  for (const bike of bikeRows) {
    byBike.set(bike.id, {
      bikeId: bike.id,
      registration: bike.registration,
      chargedCents: 0,
      collectedCents: 0,
      maintenanceCents: 0,
      netCents: 0,
    });
  }

  for (const c of chargeRows) {
    if (c.periodStart < monthStart || c.periodStart > monthEnd) continue;
    const row = byBike.get(c.bikeId);
    if (row) row.chargedCents += c.amountCents - c.waivedCents;
  }

  for (const p of paymentRows) {
    if (p.voidedAt !== null || p.kind !== "rent") continue; // deposits are held money, not rent collected
    const paidAtDate = p.paidAt.toISOString().slice(0, 10);
    if (paidAtDate < monthStart || paidAtDate > monthEnd) continue;
    const row = byBike.get(p.bikeId);
    if (row) row.collectedCents += p.amountCents;
  }

  for (const s of serviceRows) {
    if (s.performedAt < monthStart || s.performedAt > monthEnd) continue;
    if (s.costCents === null) continue;
    const row = byBike.get(s.bikeId);
    if (row) row.maintenanceCents += s.costCents;
  }

  for (const row of byBike.values()) {
    row.netCents = row.collectedCents - row.maintenanceCents;
  }

  return [...byBike.values()].sort((a, b) => a.registration.localeCompare(b.registration));
}
