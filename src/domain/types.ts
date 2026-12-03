export const EXERCISE_TYPES = [
  'weight_reps',
  'bodyweight_reps',
  'weighted_bodyweight',
  'assisted_bodyweight',
  'duration',
  'distance_time',
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export const SET_TYPES = ['normal', 'warmup', 'drop', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];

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

export const PR_KINDS = [
  'heaviest',
  'e1rm',
  'repsAtWeight',
  'mostReps',
  'leastAssist',
  'longestTime',
  'longestDistance',
  'fastestPace',
] as const;
export type PrKind = (typeof PR_KINDS)[number];

export const EMPTY_SET: SetValues = Object.freeze({
  kg: null,
  reps: null,
  rpe: null,
  durationSec: null,
  distanceM: null,
});
