import { EMPTY_SET, type SetType, type SetValues } from './types';

/**
 * "Same set number" means the ordinal among the non-warm-up (working) sets of one exercise.
 * Returns the ordinal of the set at `index`, or null when that set is a warm-up.
 */
export function workingOrdinal(sets: { setType: SetType }[], index: number): number | null {
  if (sets[index]?.setType === 'warmup') return null;
  let ordinal = 0;
  for (let i = 0; i < index; i++) if (sets[i].setType !== 'warmup') ordinal++;
  return ordinal;
}

/** The last-session set at a working ordinal. Warm-ups (null ordinal) and missing sets give null. */
function historyAt(ordinal: number | null, lastSession: (SetValues | null)[]): SetValues | null {
  if (ordinal === null) return null;
  return lastSession[ordinal] ?? null;
}

/**
 * PREV for the set at `index` of this workout. `lastSession` is indexed by working ordinal, as
 * returned by lastSessionSets. A warm-up has no match.
 */
export function previousFor(
  sets: { setType: SetType }[],
  index: number,
  lastSession: (SetValues | null)[],
): SetValues | null {
  return historyAt(workingOrdinal(sets, index), lastSession);
}

/**
 * Pre-fill for a set with working ordinal `ordinal` (null for a warm-up). Priority: last session at
 * the same ordinal, then the routine target at the same ordinal, then the previous set in this
 * workout. A warm-up skips the first two. RPE is never pre-filled.
 */
export function prefillSet(
  ordinal: number | null,
  lastSession: (SetValues | null)[],
  routineTargets: SetValues[],
  previousInWorkout: SetValues | null,
): SetValues {
  const routine = ordinal === null ? undefined : routineTargets[ordinal];
  const source = historyAt(ordinal, lastSession) ?? routine ?? previousInWorkout ?? EMPTY_SET;
  return { ...source, rpe: null };
}
