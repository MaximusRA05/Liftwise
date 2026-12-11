import type { WExercise, WSet, Workout } from '../db/repos/workouts';
import type { FlowExercise } from '../domain/supersetFlow';
import type { Unit } from '../domain/types';
import { formatWeight } from '../domain/units';

/** Finds a set and its owning exercise in the active workout. */
export function findSet(workout: Workout, setId: string): { owner: WExercise; set: WSet } | null {
  for (const owner of workout.exercises) {
    const set = owner.sets.find((item) => item.id === setId);
    if (set) return { owner, set };
  }
  return null;
}

/** Rest length for a completed exercise: its workout override, then the exercise default, then the setting. */
export function restSecFor(owner: WExercise, defaultRestSec: number): number {
  return owner.restSec ?? owner.exercise.restSec ?? defaultRestSec;
}

/** e.g. "Bench Press 82.5 kg × 8". Only the name when the set has no weight or reps. */
export function setLabel(name: string, set: WSet, unit: Unit): string {
  if (set.kg == null || set.reps == null) return name;
  return `${name} ${formatWeight(set.kg, unit)} ${unit === 'lb' ? 'lb' : 'kg'} × ${set.reps}`;
}

/** Maps a workout into the minimal shape needed by supersetFlow. */
export function flowOf(workout: Workout): FlowExercise[] {
  return workout.exercises.map((exercise) => ({
    id: exercise.id,
    group: exercise.supersetGroup,
    sets: exercise.sets.map((set) => ({ id: set.id, completed: set.completed })),
  }));
}
