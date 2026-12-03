import { EMPTY_SET, type SetValues } from './types';

/**
 * Pre-fill for the set at `position`. Priority: last session at the same position,
 * then the routine target at the same position, then the previous set in this workout.
 * RPE is never pre-filled.
 */
export function prefillSet(
  position: number,
  lastSession: SetValues[],
  routineTargets: SetValues[],
  previousInWorkout: SetValues | null,
): SetValues {
  const source = lastSession[position] ?? routineTargets[position] ?? previousInWorkout ?? EMPTY_SET;
  return { ...source, rpe: null };
}
