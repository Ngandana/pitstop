import { describe, expect, it } from "vitest";
import { nextWeekdayAfter, sentLabel, snoozeUntil } from "./snooze";

describe("nextWeekdayAfter", () => {
  it("finds the next Wednesday after a Wednesday (a week later, never today)", () => {
    expect(nextWeekdayAfter("2026-12-23", 3)).toBe("2026-12-30");
  });
  it("finds the next Tuesday from a Wednesday", () => {
    expect(nextWeekdayAfter("2026-12-23", 2)).toBe("2026-12-29");
  });
});

describe("snoozeUntil", () => {
  const now = new Date("2026-12-23T10:00:00Z");
  it("until next pay day is midnight SAST of that day", () => {
    expect(snoozeUntil("payday", now, 2).toISOString()).toBe("2026-12-28T22:00:00.000Z");
  });
  it("falls back to 7 days without a pay day", () => {
    expect(snoozeUntil("payday", now, null).toISOString()).toBe("2026-12-29T22:00:00.000Z");
  });
  it("3 days", () => {
    expect(snoozeUntil("3d", now, null).toISOString()).toBe("2026-12-25T22:00:00.000Z");
  });
});

describe("sentLabel", () => {
  const now = new Date("2026-12-23T10:00:00Z");
  it("labels recent sends by weekday", () => {
    expect(sentLabel(new Date("2026-12-22T08:00:00Z"), now)).toBe("Sent yesterday");
    expect(sentLabel(new Date("2026-12-20T08:00:00Z"), now)).toBe("Sent Sun");
    expect(sentLabel(new Date("2026-12-01T08:00:00Z"), now)).toBe("Sent 1 Dec");
  });
});
