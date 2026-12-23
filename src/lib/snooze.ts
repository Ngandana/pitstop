import { formatInTimeZone } from "date-fns-tz";

const TZ = "Africa/Johannesburg";

/** The next date (YYYY-MM-DD) strictly after `today` that falls on `weekday` (0 = Sunday ... 6 = Saturday). */
export function nextWeekdayAfter(today: string, weekday: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  const diff = (weekday - d.getUTCDay() + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export type SnoozeChoice = "payday" | "3d" | "7d";

/** When a snooze ends: the start of that day in South Africa (SAST has no DST, so +02:00 is exact). */
export function snoozeUntil(choice: SnoozeChoice, now: Date, payDayWeekday: number | null): Date {
  const today = formatInTimeZone(now, TZ, "yyyy-MM-dd");
  let date: string;
  if (choice === "payday" && payDayWeekday !== null) {
    date = nextWeekdayAfter(today, payDayWeekday);
  } else {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + (choice === "3d" ? 3 : 7));
    date = d.toISOString().slice(0, 10);
  }
  return new Date(`${date}T00:00:00+02:00`);
}

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function weekdayName(weekday: number): string {
  return DAY[weekday] ?? "";
}

/** "Sent Tue" for this week, "Sent 14 Dec" for older. */
export function sentLabel(sentAt: Date, now: Date): string {
  const days = Math.round(
    (new Date(`${formatInTimeZone(now, TZ, "yyyy-MM-dd")}T00:00:00Z`).getTime() -
      new Date(`${formatInTimeZone(sentAt, TZ, "yyyy-MM-dd")}T00:00:00Z`).getTime()) /
      86_400_000,
  );
  if (days <= 0) return "Sent today";
  if (days === 1) return "Sent yesterday";
  if (days < 7) return `Sent ${formatInTimeZone(sentAt, TZ, "EEE")}`;
  return `Sent ${formatInTimeZone(sentAt, TZ, "d MMM")}`;
}
