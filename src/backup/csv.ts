import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { exercises, workoutExercises, workoutSets, workouts } from '../db/schema';
import { distanceFromM, formatWeight } from '../domain/units';
import type { Unit } from '../domain/types';

export const CSV_HEADER = 'date,workout,exercise,set,type,weight,reps,rpe,duration,distance';

interface CsvSetRow {
  startedAt: number;
  workout: string;
  exercise: string;
  position: number;
  setType: string;
  kg: number | null;
  reps: number | null;
  rpe: number | null;
  durationSec: number | null;
  distanceM: number | null;
}

function formatCsvCell(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Local calendar date as YYYY-MM-DD. */
function formatLocalDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  const padTwo = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}`;
}

function formatDistance(distanceM: number | null, unit: Unit): string {
  if (distanceM === null) return '';
  return String(Math.round(distanceFromM(distanceM, unit) * 100) / 100);
}

function formatCsvRow(row: CsvSetRow, unit: Unit): string {
  const weight = row.kg === null ? '' : formatWeight(row.kg, unit);
  return [
    formatLocalDate(row.startedAt),
    formatCsvCell(row.workout),
    formatCsvCell(row.exercise),
    row.position + 1,
    row.setType,
    weight,
    formatCsvCell(row.reps),
    formatCsvCell(row.rpe),
    formatCsvCell(row.durationSec),
    formatDistance(row.distanceM, unit),
  ].join(',');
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

  const lines = [CSV_HEADER, ...rows.map((row) => formatCsvRow(row, unit))];
  return `${lines.join('\n')}\n`;
}
