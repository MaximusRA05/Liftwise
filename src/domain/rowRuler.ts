import type { DialScale } from './dialScale';

/** Drag distance (px) that moves the pop-out ruler one step at base speed. */
export const RULER_PX_PER_STEP = 10;
/** Fast drags move up to this many times further. */
export const RULER_MAX_GAIN = 3;
const GAIN_FROM = 300;
const GAIN_TO = 2500;

/**
 * The pop-out ruler is offered on the next set after a finished one: not done itself, and the set
 * right before it done.
 */
export function rulerEligible(sets: readonly { completed: boolean }[], index: number): boolean {
  return index > 0 && !sets[index]?.completed && sets[index - 1]?.completed === true;
}

/** Speed multiplier for a drag velocity (px/s): 1 when slow, rising smoothly to RULER_MAX_GAIN. */
export function rulerGain(velocityY: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, (Math.abs(velocityY) - GAIN_FROM) / (GAIN_TO - GAIN_FROM)));
  return 1 + (RULER_MAX_GAIN - 1) * t;
}

/**
 * Advances the continuous ruler position by one drag delta. Dragging up (negative dy) increases.
 * The result is clamped to the scale but not snapped.
 */
export function rulerAdvance(raw: number, dyPx: number, velocityY: number, scale: DialScale): number {
  'worklet';
  const next = raw - (dyPx / RULER_PX_PER_STEP) * scale.step * rulerGain(velocityY);
  return Math.min(scale.max, Math.max(scale.min, next));
}

/** Where the ruler opens: the cell's own value, else last session's, else the scale minimum (display units). */
export function rulerStart(current: number | null, last: number | null, scale: DialScale): number {
  const v = current ?? last ?? scale.min;
  return Math.min(scale.max, Math.max(scale.min, v));
}
