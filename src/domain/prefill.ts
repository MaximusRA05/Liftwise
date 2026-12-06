import { EMPTY_SET, type ExerciseType, type SetField, type SetType, type SetValues } from './types';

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

/** Starting weight (kg) for an exercise never logged before: the empty bar, a light bell, a light stack. */
const START_KG: Record<string, number> = { barbell: 20, dumbbell: 10, kettlebell: 12, cable: 20, machine: 20 };
const START_REPS = 8;

/**
 * Where the dial starts for an empty field, so the lifter nudges instead of spinning up from 0.
 * Priority: the nearest earlier set in this workout, last session at the same working ordinal, the
 * last value used in last session at any ordinal, then a sensible start for weights and reps.
 * Returns null when the field already has a value or there is nothing sensible to suggest. RPE never.
 * With `useDefaults` false the guesses are skipped: only values the lifter actually used count.
 */
export function dialStart(
  field: SetField,
  sets: ({ setType: SetType } & SetValues)[],
  index: number,
  lastSession: (SetValues | null)[],
  exercise: { type: ExerciseType; equipment: string },
  useDefaults = true,
): number | null {
  if (field === 'rpe' || sets[index]?.[field] != null) return null;
  for (let i = index - 1; i >= 0; i--) {
    const v = sets[i][field];
    if (v != null) return v;
  }
  const same = previousFor(sets, index, lastSession)?.[field];
  if (same != null) return same;
  for (let i = lastSession.length - 1; i >= 0; i--) {
    const v = lastSession[i]?.[field];
    if (v != null) return v;
  }
  if (!useDefaults) return null;
  if (field === 'reps') return START_REPS;
  if (field === 'kg' && exercise.type === 'weight_reps') return START_KG[exercise.equipment] ?? null;
  return null;
}

/**
 * Values for a one-tap log of the set at `index`: each empty field (RPE aside) takes the value the
 * lifter last used (dialStart without guesses). Empty when there is nothing to fill.
 */
export function quickLogFill(
  fields: SetField[],
  sets: ({ setType: SetType } & SetValues)[],
  index: number,
  lastSession: (SetValues | null)[],
  exercise: { type: ExerciseType; equipment: string },
): Partial<SetValues> {
  const patch: Partial<SetValues> = {};
  for (const field of fields) {
    const v = dialStart(field, sets, index, lastSession, exercise, false);
    if (v !== null) patch[field] = v;
  }
  return patch;
}
