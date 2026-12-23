import { describe, expect, it } from "vitest";
import { calculatePayoff } from "./payoff";

describe("calculatePayoff", () => {
  it("shows what is left and when it ends at the weekly pace", () => {
    const p = calculatePayoff({ totalCents: 2_800_000, weeklyCents: 80_000, paidCents: 400_000, termWeeks: 35, startDate: "2026-12-01", today: "2026-12-29" });
    expect(p.balanceCents).toBe(2_400_000);
    expect(p.weeksRemaining).toBe(30);
    expect(p.projectedFinish).toBe("2027-07-27");
    expect(p.progress).toBeCloseTo(0.1429, 3);
    expect(p.termWeeksLeft).toBe(31);
  });
  it("caps at fully paid", () => {
    const p = calculatePayoff({ totalCents: 100_000, weeklyCents: 50_000, paidCents: 130_000, termWeeks: null, startDate: "2026-12-01", today: "2026-12-29" });
    expect(p.balanceCents).toBe(0);
    expect(p.weeksRemaining).toBe(0);
    expect(p.progress).toBe(1);
    expect(p.termWeeksLeft).toBeNull();
  });
});
