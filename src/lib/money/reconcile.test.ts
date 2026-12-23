import { describe, expect, it } from "vitest";
import { planChargeChanges } from "./reconcile";
import { idealPeriods, computeNextRentPeriod } from "./rent-period";

const ch = (id: string, s: string, e: string, a: number, w = 0) => ({ id, periodStart: s, periodEnd: e, amountCents: a, waivedCents: w });

describe("whole-weeks billing", () => {
  it("starts rent on the first pay day, not at the handover", () => {
    // 2026-12-13 is a Sunday; first Wednesday is the 16th.
    const p = computeNextRentPeriod({ startedAt: "2026-12-13", rentDueWeekday: 3, weeklyRentCents: 65000, lastChargePeriodEnd: null, billingMode: "whole_weeks" });
    expect(p).toEqual({ periodStart: "2026-12-16", periodEnd: "2026-12-22", amountCents: 65000 });
  });
  it("charges the same day when the handover is on the pay day", () => {
    const p = computeNextRentPeriod({ startedAt: "2026-12-16", rentDueWeekday: 3, weeklyRentCents: 65000, lastChargePeriodEnd: null, billingMode: "whole_weeks" });
    expect(p.periodStart).toBe("2026-12-16");
  });
  it("lists only periods that have begun", () => {
    const periods = idealPeriods({ startedAt: "2026-12-13", rentDueWeekday: 3, weeklyRentCents: 65000, billingMode: "whole_weeks", asOf: "2026-12-23" });
    expect(periods.map((p) => p.periodStart)).toEqual(["2026-12-16", "2026-12-23"]);
  });
  it("applies an agreed first-period amount", () => {
    const periods = idealPeriods({ startedAt: "2026-12-13", rentDueWeekday: 3, weeklyRentCents: 65000, billingMode: "prorata", asOf: "2026-12-23", firstOverrideCents: 50000 });
    expect(periods[0].amountCents).toBe(50000);
    expect(periods[1].amountCents).toBe(65000);
  });
});

describe("planChargeChanges", () => {
  const ideal = idealPeriods({ startedAt: "2026-12-13", rentDueWeekday: 3, weeklyRentCents: 65000, billingMode: "whole_weeks", asOf: "2026-12-23" });

  it("waives stale charges in full and adds the missing periods", () => {
    const existing = [
      ch("a", "2026-12-09", "2026-12-14", 55714),
      ch("b", "2026-12-15", "2026-12-21", 65000),
      ch("c", "2026-12-22", "2026-12-28", 65000),
    ];
    const plan = planChargeChanges(existing, ideal);
    expect(plan.waive.map((w) => w.id).sort()).toEqual(["a", "b", "c"]);
    expect(plan.insert.map((p) => p.periodStart)).toEqual(["2026-12-16", "2026-12-23"]);
  });

  it("leaves matching charges alone, including partial adjustments", () => {
    const existing = [ch("x", "2026-12-16", "2026-12-22", 65000, 15000), ch("y", "2026-12-23", "2026-12-29", 65000)];
    const plan = planChargeChanges(existing, ideal);
    expect(plan.waive).toEqual([]);
    expect(plan.insert).toEqual([]);
  });

  it("does not re-waive an already fully waived stale charge", () => {
    const plan = planChargeChanges([ch("z", "2026-12-09", "2026-12-14", 55714, 55714)], ideal);
    expect(plan.waive).toEqual([]);
  });
});
