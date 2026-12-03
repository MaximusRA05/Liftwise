import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { exercises, workoutExercises, workoutSets, workouts } from '../db/schema';
import { distanceFromM, formatWeight } from '../domain/units';
import type { Unit } from '../domain/types';

export const CSV_HEADER = 'date,workout,exercise,set,type,weight,reps,rpe,duration,distance';

function cell(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Local calendar date as YYYY-MM-DD. */
function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** One row per completed set of a finished workout. Weights and distances are converted to the unit given. */
export function workoutsCsv(db: Db, unit: Unit): string {
  const rows = db
    .select({
      startedAt: workouts.startedAt,
      workout: workouts.name,
      exercise: exercises.name,
      position: workoutSets.position,
      setType: workoutSets.setType,
      kg: workoutSets.kg,
      reps: workoutSets.reps,
      rpe: workoutSets.rpe,
      durationSec: workoutSets.durationSec,
      distanceM: workoutSets.distanceM,
    })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(and(eq(workoutSets.completed, true), isNotNull(workouts.finishedAt)))
    .orderBy(asc(workouts.startedAt), asc(workoutExercises.position), asc(workoutSets.position))
    .all();

  const lines = [CSV_HEADER];
  for (const r of rows) {
    lines.push(
      [
        localDate(r.startedAt),
        cell(r.workout),
        cell(r.exercise),
        r.position + 1,
        r.setType,
        r.kg === null ? '' : formatWeight(r.kg, unit),
        cell(r.reps),
        cell(r.rpe),
        cell(r.durationSec),
        r.distanceM === null ? '' : String(Math.round(distanceFromM(r.distanceM, unit) * 100) / 100),
      ].join(','),
    );
  }
  return lines.join('\n') + '\n';
}
