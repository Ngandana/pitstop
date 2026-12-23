import { describe, expect, it } from "vitest";
import { bikeMessage, driverMessage } from "./messages";

describe("bikeMessage", () => {
  it("lists every due item in a single message", () => {
    const msg = bikeMessage({
      driverName: "Bashir",
      registration: "JDW844X",
      services: [
        { label: "Engine oil", status: "overdue", remainingText: "34 days over" },
        { label: "Brakes (inspect)", status: "overdue", remainingText: "34 days over" },
      ],
      planned: [],
      stalledText: null,
    });
    expect(msg).toContain("Hi Bashir, about JDW844X:");
    expect(msg).toContain("- Engine oil: overdue (34 days over)");
    expect(msg).toContain("- Brakes (inspect): overdue (34 days over)");
    expect(msg).toContain("bring it in");
    expect(msg.match(/Hi Bashir/g)).toHaveLength(1);
  });
});

describe("driverMessage", () => {
  it("combines rent and deposit", () => {
    const msg = driverMessage({
      driverName: "Lifan",
      arrears: { balanceCents: 105000, daysInArrears: 9 },
      depositOutstandingCents: 65000,
      licence: null,
    });
    expect(msg).toContain("R 1 050,00 owing, 9 days behind");
    expect(msg).toContain("Deposit: R 650,00 still to come");
  });
});
