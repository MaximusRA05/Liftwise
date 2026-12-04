import type { WSet } from '../db/repos/workouts';

type Snap = Pick<WSet, 'completed' | 'prs'>;

/** True only when a set goes from not completed to completed and earns a PR. Reopen and recompute stay quiet. */
export function isPrMoment(before: Snap | null, after: Snap | null): boolean {
  if (!before || !after) return false;
  return !before.completed && after.completed && after.prs.length > 0;
}

/** A badge plays its moment only for a token newer than the last one its row has seen. A remount with an old token is static. */
export function shouldPlayMoment(token: number, seen: number): boolean {
  return token > seen;
}
