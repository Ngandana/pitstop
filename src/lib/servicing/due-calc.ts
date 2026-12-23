/**
 * §5's service-due formula, verbatim:
 *
 *   progress = MAX(
 *     (current_km - last_service_km) / interval_km,
 *     (today - last_service_at) / max_interval_days
 *   )
 *
 * progress >= 0.8 -> warning, >= 1.0 -> due, >= 1.2 -> overdue.
 * Never stored — always computed at read time (§4).
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ServiceStatus = "ok" | "warning" | "due" | "overdue";

export function calculateServiceProgress(params: {
  /** null when the bike has no odometer reading yet — km-based progress can't be computed, day-based still can. */
  currentKm: number | null;
  lastServiceKm: number;
  intervalKm: number;
  lastServiceAt: Date;
  maxIntervalDays: number;
  asOf?: Date;
}): number {
  const { currentKm, lastServiceKm, intervalKm, lastServiceAt, maxIntervalDays, asOf = new Date() } =
    params;

  const kmProgress = currentKm !== null ? (currentKm - lastServiceKm) / intervalKm : 0;
  const daysSince = (asOf.getTime() - lastServiceAt.getTime()) / MS_PER_DAY;
  const dayProgress = daysSince / maxIntervalDays;

  return Math.max(kmProgress, dayProgress);
}

export function serviceStatusFromProgress(progress: number): ServiceStatus {
  if (progress >= 1.2) return "overdue";
  if (progress >= 1.0) return "due";
  if (progress >= 0.8) return "warning";
  return "ok";
}

/** Negative once overdue by distance. Null when there's no odometer reading to measure from. */
export function kmToNextService(params: {
  currentKm: number | null;
  lastServiceKm: number;
  intervalKm: number;
}): number | null {
  if (params.currentKm === null) return null;
  return params.lastServiceKm + params.intervalKm - params.currentKm;
}

export type RemainingLimit = "km" | "days";

export type ServiceRemaining = {
  /** Which rule is closest to (or furthest past) its limit — the one the status is based on. */
  limit: RemainingLimit;
  /** Negative when past the limit. Null when there is no odometer reading yet. */
  kmRemaining: number | null;
  /** Negative when past the limit. */
  daysRemaining: number;
};

/**
 * How much is left (or overdue) on the rule that is actually driving the
 * status. The status comes from MAX(km progress, day progress), so the number
 * shown beside it must come from the same rule — otherwise a service that is
 * overdue by time can read "4 807 km left".
 */
export function serviceRemaining(params: {
  currentKm: number | null;
  lastServiceKm: number;
  intervalKm: number;
  lastServiceAt: Date;
  maxIntervalDays: number;
  asOf?: Date;
}): ServiceRemaining {
  const { currentKm, lastServiceKm, intervalKm, lastServiceAt, maxIntervalDays, asOf = new Date() } = params;
  const kmProgress = currentKm !== null ? (currentKm - lastServiceKm) / intervalKm : -Infinity;
  const daysSince = (asOf.getTime() - lastServiceAt.getTime()) / MS_PER_DAY;
  const dayProgress = daysSince / maxIntervalDays;
  return {
    limit: kmProgress >= dayProgress ? "km" : "days",
    kmRemaining: kmToNextService({ currentKm, lastServiceKm, intervalKm }),
    daysRemaining: Math.round(maxIntervalDays - daysSince),
  };
}

/** "310 km left", "12 days over" — the driving rule's own figure, in plain words. */
export function describeRemaining(r: ServiceRemaining): string | null {
  const km = (n: number) => `${Math.abs(n).toLocaleString("en-ZA").replace(/\u00a0/g, " ")} km`;
  if (r.limit === "km" && r.kmRemaining !== null) {
    return r.kmRemaining >= 0 ? `${km(r.kmRemaining)} left` : `${km(r.kmRemaining)} over`;
  }
  const d = Math.abs(r.daysRemaining);
  const unit = d === 1 ? "day" : "days";
  return r.daysRemaining >= 0 ? `${d} ${unit} left` : `${d} ${unit} over`;
}
