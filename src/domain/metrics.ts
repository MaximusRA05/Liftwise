import type { ExerciseType, SetValues } from './types';
import { TYPE_CONFIG } from './exerciseTypes';

/** Epley estimated one-rep max. A single rep is already a max, so it returns the load as-is. */
export function e1rm(kg: number, reps: number): number {
  if (reps <= 1) return kg;
  return kg * (1 + reps / 30);
}

export function setVolumeKg(type: ExerciseType, s: SetValues): number {
  if (!TYPE_CONFIG[type].hasVolume) return 0;
  if (s.kg == null || s.reps == null) return 0;
  return s.kg * s.reps;
}

/** Seconds per meter, or null when distance or time is missing or not positive. */
export function pace(s: SetValues): number | null {
  if (s.distanceM == null || s.durationSec == null) return null;
  if (s.distanceM <= 0 || s.durationSec <= 0) return null;
  return s.durationSec / s.distanceM;
}
