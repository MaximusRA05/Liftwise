/** Timestamps are epoch milliseconds. Returns seconds left, never below 0. */
export function restRemaining(endsAt: number, now: number): number {
  return Math.max(0, (endsAt - now) / 1000);
}

/** New end timestamp after adding (or removing) seconds. The timer never ends before `now`. */
export function adjustRest(endsAt: number, now: number, deltaSec: number): number {
  return Math.max(now, endsAt + deltaSec * 1000);
}

/** Fraction of the rest arc still to run, 0..1 (1 at the start, 0 when done). */
export function restProgress(totalSec: number, remainingSec: number): number {
  if (totalSec <= 0) return 0;
  return Math.min(1, Math.max(0, remainingSec / totalSec));
}
