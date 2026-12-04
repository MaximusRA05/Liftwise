// Liquid-titanium stretch for a moving pill (DESIGN.md §5). Pure worklet: runs on the UI thread.

export interface StretchFrame {
  left: number;
  width: number;
  scaleY: number;
}

/** The leading edge arrives by this fraction of the move. */
const LEAD_END = 0.45;
/** The trailing edge waits until this fraction before it follows. */
const TRAIL_START = 0.3;
/** How much the pill thins at the middle of the move (scaleY 0.78). */
const THIN = 0.22;

/**
 * Shape of a pill moving from `from` to `to` (left x) at eased progress `t` (0..1).
 * The edge facing the target races ahead, the other follows, so the pill stretches and thins,
 * then pulls back to `width`. It never overshoots `to`.
 * `fromWidth` is the pill's width when the move starts: pass the current stretched width when a
 * new move interrupts one in flight, so the shape continues instead of jumping. Defaults to `width`.
 */
export function stretchFrame(from: number, to: number, width: number, t: number, fromWidth: number = width): StretchFrame {
  'worklet';
  const p = Math.min(1, Math.max(0, t));
  if (from === to && fromWidth === width) return { left: from, width, scaleY: 1 };

  const lead = Math.min(1, p / LEAD_END);
  const trail = Math.min(1, Math.max(0, (p - TRAIL_START) / (1 - TRAIL_START)));
  const right = to >= from;
  // Each edge travels from its start to its target; the leading edge on the lead curve.
  const l0 = from;
  const r0 = from + fromWidth;
  const left = l0 + (to - l0) * (right ? trail : lead);
  const rightEdge = r0 + (to + width - r0) * (right ? lead : trail);
  const scaleY = 1 - THIN * Math.sin(Math.PI * p);

  return { left, width: rightEdge - left, scaleY };
}
