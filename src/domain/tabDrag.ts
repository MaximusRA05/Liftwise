// Draggable tab pill rules (DESIGN.md §5 "Pill drag"). Pure worklets: they run on the UI thread.

/** How far past either end the pill can be pulled, at most. */
const RUBBER_MAX = 28;
/** Pull distance at which half of RUBBER_MAX is reached. */
const RUBBER_HALF = 60;
/** A flick carries the drop this far ahead (seconds of finger speed). */
const FLICK_S = 0.1;
/** Finger speed (px/s) that gives the full stretch. */
const STRETCH_SPEED = 2600;
/** Most the pill stretches along the bar from speed. */
const STRETCH_MAX = 0.32;

/** Pill left edge for a wanted `left`, resisting past 0 and `max` like an iOS scroll edge. */
export function rubberBand(left: number, max: number): number {
  'worklet';
  if (left < 0) return -RUBBER_MAX * (1 - 1 / (1 + -left / RUBBER_HALF));
  if (left > max) return max + RUBBER_MAX * (1 - 1 / (1 + (left - max) / RUBBER_HALF));
  return left;
}

/** Tab under the pill whose left edge is at `left`. */
export function hoverIndex(left: number, slot: number, count: number): number {
  'worklet';
  if (slot <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(left / slot)));
}

/** Tab the pill settles on when let go at `left` with finger speed `velocity` (px/s). A flick carries on. */
export function dropIndex(left: number, velocity: number, slot: number, count: number): number {
  'worklet';
  return hoverIndex(left + velocity * FLICK_S, slot, count);
}

/** Speed stretch: wider along the bar and thinner, back to 1 × 1 at rest. */
export function dragStretch(velocity: number): { sx: number; sy: number } {
  'worklet';
  const s = Math.min(STRETCH_MAX, Math.abs(velocity) / STRETCH_SPEED);
  return { sx: 1 + s, sy: 1 - s * 0.55 };
}

/** How much the pill covers a tab: 1 centred on it, 0 one slot or more away. */
export function coverage(pillCenter: number, itemCenter: number, slot: number): number {
  'worklet';
  if (slot <= 0) return 0;
  return Math.max(0, 1 - Math.abs(pillCenter - itemCenter) / slot);
}
