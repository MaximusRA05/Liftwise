// Slide-to-finish rules (spec: docs/superpowers/specs/2026-12-05-slide-to-finish-design.md).

/** Share of the knob's travel that counts as a finished slide. */
export const SLIDE_COMPLETE_AT = 0.9;

/** True once the knob has covered `at` of its travel (pass SLIDE_COMPLETE_AT; no default: worklets do not capture default-param identifiers). An unmeasured track (max <= 0) never completes. */
export function isSlideComplete(x: number, max: number, at: number): boolean {
  'worklet';
  return max > 0 && x >= max * at;
}

/** Track label. With sets not logged it says how many the finish drops, standing in for the old confirm. */
export function slideFinishLabel(unlogged: number): string {
  return unlogged > 0 ? `FINISH · ${unlogged} DROP` : 'FINISH ›››';
}
