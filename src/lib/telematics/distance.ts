const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Same ceiling the nightly sync applies (see validate-odometer.ts). */
export const MAX_KM_PER_DAY = 500;

export type Reading = { km: number; at: Date; override?: boolean };

/**
 * Distance covered inside [from, to) from odometer readings.
 *
 * Distance is the sum of sensible steps between consecutive readings, starting from the
 * last reading before the window (`before`):
 *  - a step that goes backwards, or covers more than MAX_KM_PER_DAY for the time that
 *    passed (e.g. a 0 km handover entry followed by thousands), is skipped, as is any
 *    step after a deliberate override (tracker swap);
 *  - a step spanning several days (syncing was down) is spread evenly over those days
 *    and only the part inside the window is counted.
 */
export function distanceInWindow(before: Reading | null, inWindow: Reading[], from: Date): number {
  let km = 0;
  let prev: Reading | null = before;
  for (const r of inWindow) {
    if (prev && !r.override) {
      const elapsedMs = r.at.getTime() - prev.at.getTime();
      const days = Math.max(elapsedMs / MS_PER_DAY, 1);
      const jump = r.km - prev.km;
      if (elapsedMs > 0 && jump >= 0 && jump <= MAX_KM_PER_DAY * days) {
        const insideMs = r.at.getTime() - Math.max(prev.at.getTime(), from.getTime());
        km += jump * (insideMs / elapsedMs);
      }
    }
    prev = r;
  }
  return Math.round(km);
}
