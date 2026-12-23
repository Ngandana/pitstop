import { describe, expect, it } from "vitest";
import { distanceInWindow } from "./distance";

const d = (s: string) => new Date(`${s}T12:00:00Z`);
const from = new Date("2026-12-01T00:00:00+02:00");

describe("distanceInWindow", () => {
  it("sums consecutive steps from the reading before the window", () => {
    const justBefore = new Date(from.getTime() - 1000);
    const km = distanceInWindow({ km: 1000, at: justBefore }, [
      { km: 1060, at: new Date(from.getTime() + 60_000) },
      { km: 1130, at: d("2026-12-02") },
    ], from);
    expect(km).toBeGreaterThanOrEqual(128); // the first step is clipped by a second at the window edge
    expect(km).toBeLessThanOrEqual(130);
  });
  it("skips an impossible jump (0 km handover entry then thousands)", () => {
    const justBefore = new Date(from.getTime() - 1000);
    const km = distanceInWindow({ km: 0, at: justBefore }, [{ km: 9000, at: new Date(from.getTime() + 3_600_000) }, { km: 9050, at: d("2026-12-02") }], from);
    expect(km).toBe(50);
  });
  it("skips backwards steps and steps after an override", () => {
    const km = distanceInWindow({ km: 500, at: new Date(from.getTime() - 1000) }, [
      { km: 400, at: d("2026-12-01") },
      { km: 100, at: d("2026-12-02"), override: true },
      { km: 160, at: d("2026-12-03") },
    ], from);
    expect(km).toBe(60);
  });
  it("counts only the part of a multi-day gap inside the window", () => {
    // 200 km over 4 days (28 Nov to 2 Dec 12:00); the window starts 1 Dec 00:00 SAST.
    const km = distanceInWindow({ km: 0, at: d("2026-11-28") }, [{ km: 200, at: d("2026-12-02") }], from);
    expect(km).toBeGreaterThan(40);
    expect(km).toBeLessThan(80);
  });
});
