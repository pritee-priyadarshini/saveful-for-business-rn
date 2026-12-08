const HOUR_MS = 60 * 60 * 1000;
const STEP_MS = 5 * 60 * 1000;

/** Default pickup start: an hour from now, rounded up to the next 5 minutes. */
export function defaultPickupFrom(now: Date = new Date()): Date {
  return new Date(Math.ceil((now.getTime() + HOUR_MS) / STEP_MS) * STEP_MS);
}

/** Default pickup end: an hour after the start (or after the default start). */
export function defaultPickupTo(from?: Date | null): Date {
  return new Date((from ?? defaultPickupFrom()).getTime() + HOUR_MS);
}

/**
 * After the start changes: the end follows it (start + 1 hour) when it is missing or no
 * longer after the start. An end someone set that still works is kept.
 */
export function pickupToAfterFromChange(from: Date, to: Date | null): Date | null {
  if (!to || to.getTime() <= from.getTime()) return defaultPickupTo(from);
  return null;
}
