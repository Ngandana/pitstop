import { describe, expect, it } from "vitest";
import { detectMoveWithoutEngine, distanceMeters } from "./position";

const home = { lat: -34.0459, lng: 18.6258 }; // Mitchells Plain area
const khayelitsha = { lat: -34.0387, lng: 18.6772 };

describe("distanceMeters", () => {
  it("is 0 for the same point and sensible for a few km", () => {
    expect(distanceMeters(home, home)).toBe(0);
    const d = distanceMeters(home, khayelitsha);
    expect(d).toBeGreaterThan(4000);
    expect(d).toBeLessThan(7000);
  });
});

describe("detectMoveWithoutEngine", () => {
  it("flags a big move with no odometer change", () => {
    const moved = detectMoveWithoutEngine({
      previous: { ...home, odometerKm: 9000 },
      next: { ...khayelitsha, odometerKm: 9000 },
    });
    expect(moved).toBeGreaterThan(4000);
  });
  it("does not flag a ridden trip (odometer advanced)", () => {
    expect(
      detectMoveWithoutEngine({ previous: { ...home, odometerKm: 9000 }, next: { ...khayelitsha, odometerKm: 9012 } }),
    ).toBeNull();
  });
  it("ignores GPS drift while parked", () => {
    expect(
      detectMoveWithoutEngine({ previous: { ...home, odometerKm: 9000 }, next: { lat: home.lat + 0.0005, lng: home.lng, odometerKm: 9000 } }),
    ).toBeNull();
  });
  it("says nothing without a previous position or odometer", () => {
    expect(detectMoveWithoutEngine({ previous: null, next: { ...home, odometerKm: 1 } })).toBeNull();
    expect(detectMoveWithoutEngine({ previous: { ...home, odometerKm: null }, next: { ...khayelitsha, odometerKm: 5 } })).toBeNull();
  });
});
