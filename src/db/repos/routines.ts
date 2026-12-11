import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import type { SetType, SetValues } from '../../domain/types';
import type { Db } from '../client';
import { routineExercises, routines, routineSets, workoutExercises, workouts, workoutSets } from '../schema';
import { getExercise, getExercisesByIds, type Exercise } from './exercises';
import type { Workout } from './workouts';

export interface RoutineExercise {
  id: string;
  exercise: Exercise;
  position: number;
  supersetGroup: string | null;
  restSec: number | null;
  targets: (SetValues & { setType: SetType })[];
}

export interface Routine {
  id: string;
  name: string;
  position: number;
  exercises: RoutineExercise[];
}

type RoutineRow = typeof routines.$inferSelect;

/** Every exercise's group counts; a group with one member is cleared (same rule as clearLoneSupersetMembers). */
function clearLoneGroups(groups: (string | null)[]): (string | null)[] {
  const counts = new Map<string, number>();
  for (const g of groups) if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  return groups.map((g) => (g && counts.get(g) === 1 ? null : g));
}

function loadRoutines(db: Db, rows: RoutineRow[]): Routine[] {
  if (rows.length === 0) return [];
  const routineIds = rows.map((r) => r.id);
  const children = db
    .select()
    .from(routineExercises)
    .where(inArray(routineExercises.routineId, routineIds))
    .orderBy(asc(routineExercises.position))
    .all();

  const byId = getExercisesByIds(db, children.map((re) => re.exerciseId));
  const reIds = children.map((re) => re.id);
  const allSets =
    reIds.length > 0
      ? db
          .select()
          .from(routineSets)
          .where(inArray(routineSets.routineExerciseId, reIds))
          .orderBy(asc(routineSets.position))
          .all()
      : [];

  const setsByRe = new Map<string, (SetValues & { setType: SetType })[]>();
  for (const s of allSets) {
    let list = setsByRe.get(s.routineExerciseId);
    if (!list) {
      list = [];
      setsByRe.set(s.routineExerciseId, list);
    }
    list.push({
      setType: s.setType,
      kg: s.kg,
      reps: s.reps,
      rpe: null,
      durationSec: s.durationSec,
      distanceM: s.distanceM,
    });
  }

  const exByRoutine = new Map<string, RoutineExercise[]>();
  for (const re of children) {
    const exercise = byId.get(re.exerciseId);
    if (!exercise) throw new Error(`Exercise missing: ${re.exerciseId}`);
    let list = exByRoutine.get(re.routineId);
    if (!list) {
      list = [];
      exByRoutine.set(re.routineId, list);
    }
    list.push({
      id: re.id,
      exercise,
      position: re.position,
      supersetGroup: re.supersetGroup,
      restSec: re.restSec,
      targets: setsByRe.get(re.id) ?? [],
    });
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    position: row.position,
    exercises: exByRoutine.get(row.id) ?? [],
  }));
}

function loadRoutine(db: Db, row: RoutineRow): Routine {
  return loadRoutines(db, [row])[0];
}

function liveRow(db: Db, id: string): RoutineRow | undefined {
  return db
    .select()
    .from(routines)
    .where(and(eq(routines.id, id), isNull(routines.deletedAt)))
    .get();
}

export function listRoutines(db: Db): Routine[] {
  const rows = db
    .select()
    .from(routines)
    .where(isNull(routines.deletedAt))
    .orderBy(asc(routines.position))
    .all();
  return loadRoutines(db, rows);
}

/** A soft-deleted routine is not found. */
export function getRoutine(db: Db, id: string): Routine | null {
  const row = liveRow(db, id);
  return row ? loadRoutine(db, row) : null;
}

/**
 * Creates a routine when `id` is omitted, or replaces the name and every child row of an existing one,
 * in one transaction. Exercise ids on the input are not kept; children get new ids.
 */
export function saveRoutine(db: Db, r: Omit<Routine, 'id' | 'position'> & { id?: string }): Routine {
  return db.transaction((tx) => writeRoutine(tx, r));
}

/** The body of saveRoutine. Callers provide the transaction, so this is never nested. */
function writeRoutine(db: Db, r: Omit<Routine, 'id' | 'position'> & { id?: string }): Routine {
  const name = r.name.trim();
  if (!name) throw new Error('Routine name is required');

  const now = Date.now();
  let id: string;
  if (r.id) {
    if (!liveRow(db, r.id)) throw new Error(`Routine not found: ${r.id}`);
    id = r.id;
    db.update(routines).set({ name, updatedAt: now }).where(eq(routines.id, id)).run();
    // Deleting the children cascades to their sets.
    db.delete(routineExercises).where(eq(routineExercises.routineId, id)).run();
  } else {
    id = randomUUID();
    const last = db
      .select({ max: sql<number | null>`max(${routines.position})` })
      .from(routines)
      .where(isNull(routines.deletedAt))
      .get();
    db.insert(routines)
      .values({ id, name, position: (last?.max ?? -1) + 1, createdAt: now, updatedAt: now })
      .run();
  }

  const groups = clearLoneGroups(r.exercises.map((e) => e.supersetGroup));
  r.exercises.forEach((ex, i) => {
    const reId = randomUUID();
    db.insert(routineExercises)
      .values({
        id: reId,
        routineId: id,
        exerciseId: ex.exercise.id,
        position: i,
        supersetGroup: groups[i],
        restSec: ex.restSec,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    ex.targets.forEach((t, j) => {
      db.insert(routineSets)
        .values({
          id: randomUUID(),
          routineExerciseId: reId,
          position: j,
          setType: t.setType,
          kg: t.kg,
          reps: t.reps,
          durationSec: t.durationSec,
          distanceM: t.distanceM,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
  });

  return loadRoutine(db, liveRow(db, id)!);
}

/**
 * Soft delete. The routine is hidden from lists and lookups. Workouts that came from it keep their
 * routineId: workout history is not rewritten.
 */
export function deleteRoutine(db: Db, id: string): void {
  const now = Date.now();
  db.update(routines).set({ deletedAt: now, updatedAt: now }).where(eq(routines.id, id)).run();
}

/** `ids` is the full list in its new order; positions become 0..n-1. */
export function reorderRoutines(db: Db, ids: string[]): void {
  db.transaction((tx) => {
    const now = Date.now();
    ids.forEach((id, position) => {
      tx.update(routines).set({ position, updatedAt: now }).where(eq(routines.id, id)).run();
    });
  });
}

/**
 * A new routine from a finished workout. Each completed set becomes a target (type and values),
 * and each exercise keeps its superset group and rest.
 */
export function routineFromWorkout(db: Db, workoutId: string, name: string): Routine {
  return db.transaction((tx) => {
    const workout = tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.id, workoutId)).get();
    if (!workout) throw new Error(`Workout not found: ${workoutId}`);

    const exercisesOfWorkout = tx
      .select()
      .from(workoutExercises)
      .where(eq(workoutExercises.workoutId, workoutId))
      .orderBy(asc(workoutExercises.position))
      .all();

    return writeRoutine(tx, {
      name: name.trim() || 'Routine',
      exercises: exercisesOfWorkout.map((we) => {
        const exercise = getExercise(tx, we.exerciseId);
        if (!exercise) throw new Error(`Exercise missing: ${we.exerciseId}`);
        const completed = tx
          .select()
          .from(workoutSets)
          .where(and(eq(workoutSets.workoutExerciseId, we.id), eq(workoutSets.completed, true)))
          .orderBy(asc(workoutSets.position))
          .all();
        return {
          id: we.id,
          exercise,
          position: we.position,
          supersetGroup: we.supersetGroup,
          restSec: we.restSec,
          targets: completed.map((s) => ({
            setType: s.setType,
            kg: s.kg,
            reps: s.reps,
            rpe: null,
            durationSec: s.durationSec,
            distanceM: s.distanceM,
          })),
        };
      }),
    });
  });
}

/**
 * A routine draft from a workout as it stands (pure, nothing written). Every exercise and every
 * set is kept, logged or not, so it captures the plan. Taken before finishWorkout drops unlogged
 * sets, and saved with saveRoutine.
 */
export function routineDraft(w: Workout, name: string): Omit<Routine, 'id' | 'position'> {
  return {
    name: name.trim() || 'Routine',
    exercises: w.exercises.map((we) => ({
      id: we.id,
      exercise: we.exercise,
      position: we.position,
      supersetGroup: we.supersetGroup,
      restSec: we.restSec,
      targets: we.sets.map((s) => ({
        setType: s.setType,
        kg: s.kg,
        reps: s.reps,
        rpe: null,
        durationSec: s.durationSec,
        distanceM: s.distanceM,
      })),
    })),
  };
}
