import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import type { ExerciseType } from '../../domain/types';
import type { Db } from '../client';
import { exercises } from '../schema';

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  equipment: string;
  muscle: string;
  isCustom: boolean;
  restSec: number | null;
}

export type ExerciseInput = Omit<Exercise, 'id' | 'isCustom'>;

export interface ExerciseQuery {
  search?: string;
  muscle?: string;
  equipment?: string;
}

export const EXERCISE_TYPES: { value: ExerciseType; label: string }[] = [
  { value: 'weight_reps', label: 'Weight & reps' },
  { value: 'bodyweight_reps', label: 'Bodyweight reps' },
  { value: 'weighted_bodyweight', label: 'Weighted bodyweight' },
  { value: 'assisted_bodyweight', label: 'Assisted bodyweight' },
  { value: 'duration', label: 'Duration' },
  { value: 'distance_time', label: 'Distance & time' },
];

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core', 'full body', 'cardio'];

export const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];

const SHAPE = {
  id: exercises.id,
  name: exercises.name,
  type: exercises.type,
  equipment: exercises.equipment,
  muscle: exercises.muscle,
  isCustom: exercises.isCustom,
  restSec: exercises.restSec,
};

/** Excludes deleted exercises, sorted by name. Search is case-insensitive and matches anywhere in the name. */
export function listExercises(db: Db, q: ExerciseQuery = {}): Exercise[] {
  const conditions = [isNull(exercises.deletedAt)];
  const term = q.search?.trim();
  if (term) {
    // '!' is the LIKE escape character so that user-typed % and _ match literally.
    const pattern = `%${term.replace(/[!%_]/g, '!$&')}%`;
    conditions.push(sql`lower(${exercises.name}) LIKE lower(${pattern}) ESCAPE '!'`);
  }
  if (q.muscle) conditions.push(eq(exercises.muscle, q.muscle));
  if (q.equipment) conditions.push(eq(exercises.equipment, q.equipment));
  return db
    .select(SHAPE)
    .from(exercises)
    .where(and(...conditions))
    .orderBy(sql`${exercises.name} COLLATE NOCASE`)
    .all();
}

/** Number of exercises (not deleted) per muscle. Muscles with none are left out. */
export function muscleCounts(db: Db): Record<string, number> {
  const rows = db
    .select({ muscle: exercises.muscle, n: sql<number>`count(*)` })
    .from(exercises)
    .where(isNull(exercises.deletedAt))
    .groupBy(exercises.muscle)
    .all();
  const out: Record<string, number> = {};
  for (const r of rows) out[r.muscle] = Number(r.n);
  return out;
}

/** The equipment used by a muscle's exercises (not deleted), in `EQUIPMENT` order, unknown values last. */
export function equipmentFor(db: Db, muscle: string): string[] {
  const rows = db
    .selectDistinct({ equipment: exercises.equipment })
    .from(exercises)
    .where(and(isNull(exercises.deletedAt), eq(exercises.muscle, muscle)))
    .all();
  const rank = (e: string) => {
    const i = EQUIPMENT.indexOf(e);
    return i === -1 ? EQUIPMENT.length : i;
  };
  return rows.map((r) => r.equipment).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Includes deleted exercises, so past workouts can still show their names. */
export function getExercise(db: Db, id: string): Exercise | null {
  return db.select(SHAPE).from(exercises).where(eq(exercises.id, id)).get() ?? null;
}

/** Batch lookup by id (includes deleted exercises). Avoids N+1 queries when loading workouts or routines. */
export function getExercisesByIds(db: Db, ids: string[]): Map<string, Exercise> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = db.select(SHAPE).from(exercises).where(inArray(exercises.id, unique)).all();
  return new Map(rows.map((e) => [e.id, e]));
}

export function createExercise(db: Db, input: ExerciseInput): Exercise {
  const name = input.name.trim();
  if (!name) throw new Error('Exercise name is required');

  const id = randomUUID();
  const now = Date.now();
  db.insert(exercises)
    .values({
      id,
      name,
      type: input.type,
      equipment: input.equipment,
      muscle: input.muscle,
      isCustom: true,
      restSec: input.restSec ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const created = getExercise(db, id);
  if (!created) throw new Error(`Exercise ${id} missing after insert`);
  return created;
}

/** Soft-deletes a custom exercise. Seeded exercises cannot be deleted and throw. */
export function deleteExercise(db: Db, id: string): void {
  const row = getExercise(db, id);
  if (!row) throw new Error(`Exercise not found: ${id}`);
  if (!row.isCustom) throw new Error('Seeded exercises cannot be deleted');

  const now = Date.now();
  db.update(exercises)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(exercises.id, id), eq(exercises.isCustom, true), isNull(exercises.deletedAt)))
    .run();
}
