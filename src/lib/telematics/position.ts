const EARTH_RADIUS_M = 6_371_000;

/** Straight-line distance between two GPS points, in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** A real move is bigger than GPS drift while parked (typically up to a few dozen metres). */
export const MOVED_THRESHOLD_M = 500;
/** The odometer barely changed: the engine was not running for that distance. */
export const ODOMETER_SLACK_KM = 1;

/**
 * "Moved without the engine": the bike is somewhere else, but its odometer did
 * not advance. That is what being carried on a truck or towed looks like, which
 * is the signal that matters on an uninsured bike. Returns the distance in
 * metres when it happened, otherwise null.
 */
export function detectMoveWithoutEngine(params: {
  previous: { lat: number; lng: number; odometerKm: number | null } | null;
  next: { lat: number; lng: number; odometerKm: number | null };
}): number | null {
  const { previous, next } = params;
  if (!previous || previous.odometerKm === null || next.odometerKm === null) return null;
  const moved = distanceMeters({ lat: previous.lat, lng: previous.lng }, { lat: next.lat, lng: next.lng });
  if (moved < MOVED_THRESHOLD_M) return null;
  const odometerChange = next.odometerKm - previous.odometerKm;
  return odometerChange <= ODOMETER_SLACK_KM ? moved : null;
}
