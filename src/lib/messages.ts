import { formatCents } from "@/lib/format";

/**
 * WhatsApp texts for Today's cards. One message per bike and one per driver,
 * each listing everything that is due, so a driver gets a single message per
 * subject instead of one per item.
 */

const STATUS_WORD = { overdue: "overdue", due: "due now", warning: "coming up" } as const;

export function bikeMessage(p: {
  driverName: string;
  registration: string;
  services: { label: string; status: "warning" | "due" | "overdue"; remainingText: string | null }[];
  planned: { label: string; whenText: string }[];
  stalledText: string | null;
  /** Rent-to-own: servicing is the driver's to book and pay for. */
  driverPays?: boolean;
}): string {
  const lines: string[] = [];
  for (const s of p.services) {
    lines.push(`- ${s.label}: ${STATUS_WORD[s.status]}${s.remainingText ? ` (${s.remainingText})` : ""}`);
  }
  for (const pl of p.planned) lines.push(`- ${pl.label}: ${pl.whenText}`);
  if (p.stalledText) lines.push(`- ${p.stalledText}`);

  const hasService = p.services.length > 0 || p.planned.length > 0;
  const closing = !hasService
    ? "Please check in when you get a chance."
    : p.driverPays
      ? "As this bike is on rent-to-own, servicing is yours to book and pay for. Please get it done and send me the slip."
      : "Please bring it in when you can.";
  return [`Hi ${p.driverName}, about ${p.registration}:`, ...lines, closing, "- RideStack"].join("\n");
}

export function driverMessage(p: {
  driverName: string;
  arrears: { balanceCents: number; daysInArrears: number } | null;
  depositOutstandingCents: number;
  licence: { text: string } | null;
}): string {
  const lines: string[] = [];
  if (p.arrears) {
    lines.push(
      `- Rent: ${formatCents(p.arrears.balanceCents)} owing, ${p.arrears.daysInArrears} day${p.arrears.daysInArrears === 1 ? "" : "s"} behind`,
    );
  }
  if (p.depositOutstandingCents > 0) lines.push(`- Deposit: ${formatCents(p.depositOutstandingCents)} still to come`);
  if (p.licence) lines.push(`- Licence: ${p.licence.text}. Please renew it and send a copy.`);
  const asksForMoney = !!p.arrears || p.depositOutstandingCents > 0;
  return [`Hi ${p.driverName}, a quick reminder:`, ...lines, asksForMoney ? "Please settle when you can." : "Thank you.", "- RideStack"].join("\n");
}

export function dayWord(days: number): string {
  if (days < 0) return `was planned ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
  if (days === 0) return "is planned for today";
  if (days === 1) return "is planned for tomorrow";
  return `is planned in ${days} days`;
}
