import { and, asc, desc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import { assignments, bikes, expenses, odometerReadings, payments, rentCharges, services } from "@/db/schema";
import { distanceInWindow } from "@/lib/telematics/distance";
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
  /** Services logged with a cost. */
  maintenanceCents: number;
  /** Other costs entered against this bike: tyres, repairs, the box, insurance... */
  expensesCents: number;
  /** collected - maintenance - expenses */
  netCents: number;
  /** Distance covered in the month, from plausible odometer steps. */
  kmDriven: number;
  /** (maintenance + expenses) per km driven, in cents; null when no distance is known. */
  costPerKmCents: number | null;
};

export type ExpenseRow = {
  id: string;
  bikeId: string | null;
  registration: string | null;
  category: string;
  amountCents: number;
  incurredOn: string;
  note: string | null;
};

export type Ledger = {
  rows: LedgerRow[];
  /** Costs not tied to one bike, e.g. the Cartrack subscription. */
  fleetExpensesCents: number;
  expenses: ExpenseRow[];
};

/**
 * §7's /ledger screen for one calendar month: rent charged vs collected, what the
 * bike cost to keep on the road (services + expenses), the true net, and cost per
 * km. rent_charges/payments don't carry bike_id directly (they key off
 * assignment_id), so those join through assignments. Aggregated in JS: the data is
 * small-fleet sized.
 */
export async function getLedgerForMonth(orgId: string, monthStart: string, monthEnd: string): Promise<Ledger> {
  const from = new Date(`${monthStart}T00:00:00+02:00`);
  const next = new Date(`${monthEnd}T00:00:00+02:00`);
  next.setUTCDate(next.getUTCDate() + 1);

  const [chargeRows, paymentRows, serviceRows, bikeRows, expenseRows, readingRows, priorRows] = await Promise.all([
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
    db.query.bikes.findMany({ where: and(eq(bikes.orgId, orgId), isNull(bikes.deletedAt)) }),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.orgId, orgId), isNull(expenses.voidedAt), gte(expenses.incurredOn, monthStart), lte(expenses.incurredOn, monthEnd)))
      .orderBy(desc(expenses.incurredOn)),
    db
      .select({ bikeId: odometerReadings.bikeId, km: odometerReadings.readingKm, at: odometerReadings.recordedAt, override: odometerReadings.overrideFlag })
      .from(odometerReadings)
      .where(and(eq(odometerReadings.orgId, orgId), gte(odometerReadings.recordedAt, from), lt(odometerReadings.recordedAt, next)))
      .orderBy(asc(odometerReadings.recordedAt)),
    db
      .selectDistinctOn([odometerReadings.bikeId], { bikeId: odometerReadings.bikeId, km: odometerReadings.readingKm, at: odometerReadings.recordedAt })
      .from(odometerReadings)
      .where(and(eq(odometerReadings.orgId, orgId), lt(odometerReadings.recordedAt, from)))
      .orderBy(odometerReadings.bikeId, desc(odometerReadings.recordedAt)),
  ]);

  const byBike = new Map<string, LedgerRow>();
  for (const bike of bikeRows) {
    const before = priorRows.find((r) => r.bikeId === bike.id);
    const kmDriven = distanceInWindow(
      before ? { km: before.km, at: before.at } : null,
      readingRows.filter((r) => r.bikeId === bike.id).map((r) => ({ km: r.km, at: r.at, override: r.override })),
      from,
    );
    byBike.set(bike.id, {
      bikeId: bike.id,
      registration: bike.registration,
      chargedCents: 0,
      collectedCents: 0,
      maintenanceCents: 0,
      expensesCents: 0,
      netCents: 0,
      kmDriven,
      costPerKmCents: null,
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

  let fleetExpensesCents = 0;
  const bikeName = new Map(bikeRows.map((b) => [b.id, b.registration]));
  for (const e of expenseRows) {
    if (e.bikeId === null) fleetExpensesCents += e.amountCents;
    else {
      const row = byBike.get(e.bikeId);
      if (row) row.expensesCents += e.amountCents;
    }
  }

  for (const row of byBike.values()) {
    row.netCents = row.collectedCents - row.maintenanceCents - row.expensesCents;
    const cost = row.maintenanceCents + row.expensesCents;
    row.costPerKmCents = row.kmDriven > 0 && cost > 0 ? Math.round(cost / row.kmDriven) : null;
  }

  return {
    rows: [...byBike.values()].sort((a, b) => a.registration.localeCompare(b.registration)),
    fleetExpensesCents,
    expenses: expenseRows.map((e) => ({
      id: e.id,
      bikeId: e.bikeId,
      registration: e.bikeId ? (bikeName.get(e.bikeId) ?? null) : null,
      category: e.category,
      amountCents: e.amountCents,
      incurredOn: e.incurredOn,
      note: e.note,
    })),
  };
}
