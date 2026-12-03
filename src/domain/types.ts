export type ExerciseType =
  | 'weight_reps'
  | 'bodyweight_reps'
  | 'weighted_bodyweight'
  | 'assisted_bodyweight'
  | 'duration'
  | 'distance_time';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

export type Unit = 'kg' | 'lb';

export type SetField = 'kg' | 'reps' | 'rpe' | 'durationSec' | 'distanceM';

/** `kg` means: load (weight_reps), added load (weighted_bodyweight, duration), or assistance (assisted_bodyweight). */
export interface SetValues {
  kg: number | null;
  reps: number | null;
  rpe: number | null;
  durationSec: number | null;
  distanceM: number | null;
}

export type PrKind =
  | 'heaviest'
  | 'e1rm'
  | 'repsAtWeight'
  | 'mostReps'
  | 'leastAssist'
  | 'longestTime'
  | 'longestDistance'
  | 'fastestPace';

export const EMPTY_SET: SetValues = Object.freeze({
  kg: null,
  reps: null,
  rpe: null,
  durationSec: null,
  distanceM: null,
});
