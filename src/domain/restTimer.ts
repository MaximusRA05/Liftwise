/** Timestamps are epoch milliseconds. Returns seconds left, never below 0. */
export function restRemaining(endsAt: number, now: number): number {
  return Math.max(0, (endsAt - now) / 1000);
}

/**
 * New end timestamp after adding (or removing) seconds. An expired timer is adjusted from now,
 * so +15 after expiry gives 15 s from now. The result never falls before `now`.
 */
export function adjustRest(endsAt: number, now: number, deltaSec: number): number {
  const base = Math.max(endsAt, now);
  return Math.max(now, base + deltaSec * 1000);
}

/** A rest that runs out is announced with a haptic only when it is seen this soon after its end. */
export const EXPIRY_BUZZ_WINDOW_MS = 2000;

/**
 * True when a rest ending at `endsAt` is observed within the buzz window of its end. A later
 * observation means the app was backgrounded: the scheduled notification was the alert, so no haptic.
 */
export function shouldBuzzOnExpiry(endsAt: number, now: number): boolean {
  const late = now - endsAt;
  return late >= 0 && late <= EXPIRY_BUZZ_WINDOW_MS;
}

/** Fraction of the rest arc still to run, 0..1 (1 at the start, 0 when done). */
export function restProgress(totalSec: number, remainingSec: number): number {
  if (totalSec <= 0) return 0;
  return Math.min(1, Math.max(0, remainingSec / totalSec));
}

/** A finished rest stays on screen as GO until acknowledged, but not forever. */
export const REST_DONE_TTL_MS = 15 * 60_000;

/** Whether a persisted rest is restored on launch: only inside an active workout, running or recently done. */
export function keepRestOnHydrate(endsAt: number, now: number, workoutActive: boolean): boolean {
  if (!workoutActive) return false;
  if (endsAt > now) return true;
  return now - endsAt <= REST_DONE_TTL_MS;
}
