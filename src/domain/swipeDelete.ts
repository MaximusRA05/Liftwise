// Swipe-to-delete rules (DESIGN.md §5, "Swipe to delete").

/** Share of the row's width a swipe must cover to arm the delete. */
export const SWIPE_ARM_AT = 0.5;

/** Distance in px a routine card must be dragged for it to rest open. */
export const REVEAL_OPEN_AT = 50;
/** Where an open routine card rests, in px. */
export const REVEAL_WIDTH = 100;

/** True once a leftward drag of `dx` px (negative or positive) covers `at` of `width`. An unmeasured row never arms. */
export function isSwipeArmed(dx: number, width: number, at: number): boolean {
  'worklet';
  return width > 0 && Math.abs(dx) >= width * at;
}

/** Toast text for a deleted set: its number, or its type letter for warm-up, drop and failure sets. */
export function deletedSetLabel(setType: 'normal' | 'warmup' | 'drop' | 'failure', position: number): string {
  const letter = { normal: String(position + 1), warmup: 'W', drop: 'D', failure: 'F' }[setType];
  return `SET ${letter} DELETED`;
}
