import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, ne, or, type SQL } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import { setVolumeKg } from '../../domain/metrics';
import { prefillSet } from '../../domain/prefill';
import { applyToBests, computePrsForHistory, detectPrs, EMPTY_BESTS, type Bests } from '../../domain/records';
import type { PrKind, SetType, SetValues } from '../../domain/types';
import type { Db } from '../client';
import { workoutExercises, workouts, workoutSets } from '../schema';
import { getExercise, getExercisesByIds, type Exercise } from './exercises';
import { getRoutine } from './routines';

export interface WSet extends SetValues {
  id: string;
  position: number;
  setType: SetType;
  completed: boolean;
  completedAt: number | null;
  prs: PrKind[];
}

export interface WExercise {
  id: string;
  exercise: Exercise;
  position: number;
  supersetGroup: string | null;
  restSec: number | null;
  sets: WSet[];
}

export interface Workout {
  id: string;
  routineId: string | null;
  name: string;
  startedAt: number;
  finishedAt: number | null;
  note: string;
  exercises: WExercise[];
}

type WorkoutRow = typeof workouts.$inferSelect;
type ExerciseRow = typeof workoutExercises.$inferSelect;
type SetRow = typeof workoutSets.$inferSelect;

function valuesOf(r: SetRow): SetValues {
  return { kg: r.kg, reps: r.reps, rpe: r.rpe, durationSec: r.durationSec, distanceM: r.distanceM };
}

function toWSet(r: SetRow): WSet {
  return {
    ...valuesOf(r),
    id: r.id,
    position: r.position,
    setType: r.setType,
    completed: r.completed,
    completedAt: r.completedAt,
    prs: r.prs,
  };
}

function workoutRow(db: Db, id: string): WorkoutRow | undefined {
  return db.select().from(workouts).where(eq(workouts.id, id)).get();
}

function exerciseRow(db: Db, id: string): ExerciseRow {
  const row = db.select().from(workoutExercises).where(eq(workoutExercises.id, id)).get();
  if (!row) throw new Error(`Workout exercise not found: ${id}`);
  return row;
}

function setRow(db: Db, id: string): SetRow {
  const row = db.select().from(workoutSets).where(eq(workoutSets.id, id)).get();
  if (!row) throw new Error(`Set not found: ${id}`);
  return row;
}

function exerciseRowsOf(db: Db, workoutId: string): ExerciseRow[] {
  return db
    .select()
    .from(workoutExercises)
    .where(eq(workoutExercises.workoutId, workoutId))
    .orderBy(asc(workoutExercises.position))
    .all();
}

function setRowsOf(db: Db, workoutExerciseId: string): SetRow[] {
  return db
    .select()
    .from(workoutSets)
    .where(eq(workoutSets.workoutExerciseId, workoutExerciseId))
    .orderBy(asc(workoutSets.position))
    .all();
}

function loadExercise(db: Db, row: ExerciseRow): WExercise {
  const exercise = getExercise(db, row.exerciseId);
  if (!exercise) throw new Error(`Exercise missing: ${row.exerciseId}`);
  return {
    id: row.id,
    exercise,
    position: row.position,
    supersetGroup: row.supersetGroup,
    restSec: row.restSec,
    sets: setRowsOf(db, row.id).map(toWSet),
  };
}

function loadWorkouts(db: Db, rows: WorkoutRow[]): Workout[] {
  if (rows.length === 0) return [];
  const workoutIds = rows.map((r) => r.id);
  const weRows = db
    .select()
    .from(workoutExercises)
    .where(inArray(workoutExercises.workoutId, workoutIds))
    .orderBy(asc(workoutExercises.position))
    .all();

  const byId = getExercisesByIds(db, weRows.map((e) => e.exerciseId));
  const weIds = weRows.map((e) => e.id);
  const allSets =
    weIds.length > 0
      ? db
          .select()
          .from(workoutSets)
          .where(inArray(workoutSets.workoutExerciseId, weIds))
          .orderBy(asc(workoutSets.position))
          .all()
      : [];

  const setsByWe = new Map<string, WSet[]>();
  for (const s of allSets) {
    let list = setsByWe.get(s.workoutExerciseId);
    if (!list) {
      list = [];
      setsByWe.set(s.workoutExerciseId, list);
    }
    list.push(toWSet(s));
  }

  const exByWorkout = new Map<string, WExercise[]>();
  for (const e of weRows) {
    const exercise = byId.get(e.exerciseId);
    if (!exercise) throw new Error(`Exercise missing: ${e.exerciseId}`);
    let list = exByWorkout.get(e.workoutId);
    if (!list) {
      list = [];
      exByWorkout.set(e.workoutId, list);
    }
    list.push({
      id: e.id,
      exercise,
      position: e.position,
      supersetGroup: e.supersetGroup,
      restSec: e.restSec,
      sets: setsByWe.get(e.id) ?? [],
    });
  }

  return rows.map((row) => ({
    id: row.id,
    routineId: row.routineId,
    name: row.name,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    note: row.note,
    exercises: exByWorkout.get(row.id) ?? [],
  }));
}

function loadWorkout(db: Db, row: WorkoutRow): Workout {
  return loadWorkouts(db, [row])[0];
}

function touchWorkout(db: Db, workoutId: string, now: number): void {
  db.update(workouts).set({ updatedAt: now }).where(eq(workouts.id, workoutId)).run();
}

/** Keeps positions contiguous from 0. Only rows whose position changes are written. */
function renumberExercises(db: Db, workoutId: string, now: number): void {
  exerciseRowsOf(db, workoutId).forEach((row, i) => {
    if (row.position !== i) {
      db.update(workoutExercises).set({ position: i, updatedAt: now }).where(eq(workoutExercises.id, row.id)).run();
    }
  });
}

function renumberSets(db: Db, workoutExerciseId: string, now: number): void {
  setRowsOf(db, workoutExerciseId).forEach((row, i) => {
    if (row.position !== i) {
      db.update(workoutSets).set({ position: i, updatedAt: now }).where(eq(workoutSets.id, row.id)).run();
    }
  });
}

/** Inserts an uncompleted set with the given values at `position` and returns its id. */
function insertSet(db: Db, we: ExerciseRow, position: number, values: SetValues, setType: SetType, now: number): string {
  const id = randomUUID();
  db.insert(workoutSets)
    .values({
      id,
      workoutExerciseId: we.id,
      position,
      setType,
      kg: values.kg,
      reps: values.reps,
      rpe: null,
      durationSec: values.durationSec,
      distanceM: values.distanceM,
      completed: false,
      completedAt: null,
      prs: [],
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

/**
 * Inserts a working set pre-filled at `position` and returns its id. `routineTargets` are the
 * routine's working targets (warm-ups left out), indexed by working ordinal.
 */
function insertPrefilledSet(
  db: Db,
  we: ExerciseRow,
  position: number,
  previous: SetValues | null,
  now: number,
  setType: SetType = 'normal',
  routineTargets: SetValues[] = [],
): string {
  // The new set is a working set, so its ordinal is the count of working sets already logged.
  const ordinal = setRowsOf(db, we.id).filter((s) => s.setType !== 'warmup').length;
  const pre = prefillSet(ordinal, lastSessionSets(db, we.exerciseId, we.workoutId), routineTargets, previous);
  return insertSet(db, we, position, pre, setType, now);
}

/** Completed, non-warm-up sets of one exercise that count as history for PR checks. */
function priorCompletedSets(
  db: Db,
  exerciseId: string,
  workoutId: string,
  now: number,
  excludeSetId: string,
): SetValues[] {
  return db
    .select({ set: workoutSets })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workoutExercises.exerciseId, exerciseId),
        eq(workoutSets.completed, true),
        ne(workoutSets.setType, 'warmup'),
        ne(workoutSets.id, excludeSetId),
        lte(workoutSets.completedAt, now),
        or(
          eq(workouts.id, workoutId),
          and(isNotNull(workouts.finishedAt), lte(workouts.finishedAt, now)),
        ),
      ),
    )
    .orderBy(asc(workoutSets.completedAt))
    .all()
    .map((r) => valuesOf(r.set));
}

function sameKinds(a: PrKind[], b: PrKind[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function startWorkout(db: Db, from: { name?: string }, now: number): Workout {
  return db.transaction((tx) => {
    const active = tx.select({ id: workouts.id }).from(workouts).where(isNull(workouts.finishedAt)).get();
    if (active) throw new Error('active workout exists');
    const id = randomUUID();
    tx.insert(workouts)
      .values({
        id,
        routineId: null,
        name: from.name?.trim() || 'Workout',
        startedAt: now,
        finishedAt: null,
        note: '',
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return loadWorkout(tx, workoutRow(tx, id)!);
  });
}

/**
 * Starts a workout from a routine: its exercises, groups and rest, with one set per routine target.
 * A set's values follow prefillSet (last session, then the routine target, then the previous set).
 * A warm-up target keeps its own values, since warm-ups never take history or routine values.
 * An exercise with no targets gets one blank pre-filled set, as addExercise does.
 */
export function startWorkoutFromRoutine(db: Db, routineId: string, now: number): Workout {
  return db.transaction((tx) => {
    const active = tx.select({ id: workouts.id }).from(workouts).where(isNull(workouts.finishedAt)).get();
    if (active) throw new Error('active workout exists');
    const routine = getRoutine(tx, routineId);
    if (!routine) throw new Error(`Routine not found: ${routineId}`);

    const id = randomUUID();
    tx.insert(workouts)
      .values({
        id,
        routineId: routine.id,
        name: routine.name,
        startedAt: now,
        finishedAt: null,
        note: '',
        createdAt: now,
        updatedAt: now,
      })
      .run();

    routine.exercises.forEach((re, i) => {
      const weId = randomUUID();
      tx.insert(workoutExercises)
        .values({
          id: weId,
          workoutId: id,
          exerciseId: re.exercise.id,
          position: i,
          supersetGroup: re.supersetGroup,
          restSec: re.restSec,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      const we = exerciseRow(tx, weId);
      const working = re.targets.filter((t) => t.setType !== 'warmup');

      if (re.targets.length === 0) {
        insertPrefilledSet(tx, we, 0, null, now);
        return;
      }
      let previous: SetValues | null = null;
      re.targets.forEach((t, position) => {
        const setId =
          t.setType === 'warmup'
            ? insertSet(tx, we, position, t, 'warmup', now)
            : insertPrefilledSet(tx, we, position, previous, now, t.setType, working);
        previous = valuesOf(setRow(tx, setId));
      });
    });

    touchWorkout(tx, id, now);
    return loadWorkout(tx, workoutRow(tx, id)!);
  });
}

export function getActiveWorkout(db: Db): Workout | null {
  const row = db
    .select()
    .from(workouts)
    .where(isNull(workouts.finishedAt))
    .orderBy(desc(workouts.startedAt))
    .limit(1)
    .get();
  return row ? loadWorkout(db, row) : null;
}

export function getWorkout(db: Db, id: string): Workout | null {
  const row = workoutRow(db, id);
  return row ? loadWorkout(db, row) : null;
}

export function addExercise(db: Db, workoutId: string, exerciseId: string): WExercise {
  return db.transaction((tx) => {
    const now = Date.now();
    if (!getExercise(tx, exerciseId)) throw new Error(`Exercise not found: ${exerciseId}`);
    const position = exerciseRowsOf(tx, workoutId).length;
    const id = randomUUID();
    tx.insert(workoutExercises)
      .values({
        id,
        workoutId,
        exerciseId,
        position,
        supersetGroup: null,
        restSec: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const we = exerciseRow(tx, id);
    insertPrefilledSet(tx, we, 0, null, now);
    touchWorkout(tx, workoutId, now);
    return loadExercise(tx, exerciseRow(tx, id));
  });
}

export function removeExercise(db: Db, workoutExerciseId: string): void {
  db.transaction((tx) => {
    const now = Date.now();
    const we = exerciseRow(tx, workoutExerciseId);
    tx.delete(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).run();
    renumberExercises(tx, we.workoutId, now);
    clearLoneSupersetMembers(tx, we.workoutId, now);
    recomputePrsWith(tx, we.exerciseId, now);
    touchWorkout(tx, we.workoutId, now);
  });
}

export function setSuperset(db: Db, workoutExerciseIds: string[], group: string | null): void {
  db.transaction((tx) => {
    const now = Date.now();
    const touched = new Set<string>();
    for (const id of workoutExerciseIds) {
      const we = exerciseRow(tx, id);
      tx.update(workoutExercises).set({ supersetGroup: group, updatedAt: now }).where(eq(workoutExercises.id, id)).run();
      touched.add(we.workoutId);
    }
    for (const workoutId of touched) {
      clearLoneSupersetMembers(tx, workoutId, now);
      touchWorkout(tx, workoutId, now);
    }
  });
}

/** A superset group needs at least two exercises, so a group left with one member is cleared. */
function clearLoneSupersetMembers(db: Db, workoutId: string, now: number): void {
  const rows = exerciseRowsOf(db, workoutId);
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.supersetGroup) counts.set(row.supersetGroup, (counts.get(row.supersetGroup) ?? 0) + 1);
  }
  for (const row of rows) {
    if (row.supersetGroup && counts.get(row.supersetGroup) === 1) {
      db.update(workoutExercises).set({ supersetGroup: null, updatedAt: now }).where(eq(workoutExercises.id, row.id)).run();
    }
  }
}

export function addSet(db: Db, workoutExerciseId: string): WSet {
  return db.transaction((tx) => {
    const now = Date.now();
    const we = exerciseRow(tx, workoutExerciseId);
    const existing = setRowsOf(tx, workoutExerciseId);
    const previous = existing.length > 0 ? valuesOf(existing[existing.length - 1]) : null;
    const id = insertPrefilledSet(tx, we, existing.length, previous, now);
    touchWorkout(tx, we.workoutId, now);
    return toWSet(setRow(tx, id));
  });
}

/** Everything needed to put a deleted set back exactly as it was. */
export interface SetSnapshot extends SetValues {
  id: string;
  workoutId: string;
  workoutExerciseId: string;
  position: number;
  setType: SetType;
  completed: boolean;
  completedAt: number | null;
  prs: PrKind[];
}

/** Deletes a set and returns a snapshot that restoreSet can reinsert. */
export function removeSet(db: Db, setId: string): SetSnapshot {
  return db.transaction((tx) => {
    const now = Date.now();
    const row = setRow(tx, setId);
    const we = exerciseRow(tx, row.workoutExerciseId);
    tx.delete(workoutSets).where(eq(workoutSets.id, setId)).run();
    renumberSets(tx, we.id, now);
    // Later completed sets may have been PRs only because of the removed set.
    if (row.completed) recomputePrsWith(tx, we.exerciseId, now);
    touchWorkout(tx, we.workoutId, now);
    return {
      ...valuesOf(row),
      id: row.id,
      workoutId: we.workoutId,
      workoutExerciseId: row.workoutExerciseId,
      position: row.position,
      setType: row.setType,
      completed: row.completed,
      completedAt: row.completedAt,
      prs: row.prs,
    };
  });
}

/**
 * Undoes removeSet: reinserts the set with its old id, values and type at its old position
 * (clamped to the end), renumbers the exercise's sets and recomputes PRs if it was completed.
 * Throws when the exercise is gone (workout discarded). Does nothing if the set already exists.
 */
export function restoreSet(db: Db, snap: SetSnapshot): void {
  db.transaction((tx) => {
    const now = Date.now();
    const we = exerciseRow(tx, snap.workoutExerciseId);
    if (tx.select().from(workoutSets).where(eq(workoutSets.id, snap.id)).get()) return;
    const existing = setRowsOf(tx, we.id);
    const position = Math.max(0, Math.min(snap.position, existing.length));
    for (const row of existing) {
      if (row.position >= position) {
        tx.update(workoutSets).set({ position: row.position + 1, updatedAt: now }).where(eq(workoutSets.id, row.id)).run();
      }
    }
    tx.insert(workoutSets)
      .values({
        id: snap.id,
        workoutExerciseId: we.id,
        position,
        setType: snap.setType,
        kg: snap.kg,
        reps: snap.reps,
        rpe: snap.rpe,
        durationSec: snap.durationSec,
        distanceM: snap.distanceM,
        completed: snap.completed,
        completedAt: snap.completedAt,
        prs: [],
        createdAt: now,
        updatedAt: now,
      })
      .run();
    renumberSets(tx, we.id, now);
    // The restored set may be the earlier best again, so later sets can lose their PRs.
    if (snap.completed) recomputePrsWith(tx, we.exerciseId, now);
    touchWorkout(tx, we.workoutId, now);
  });
}

export function updateSet(db: Db, setId: string, patch: Partial<SetValues & { setType: SetType }>): void {
  db.transaction((tx) => {
    const now = Date.now();
    const row = setRow(tx, setId);
    const we = exerciseRow(tx, row.workoutExerciseId);
    const pick = <K extends keyof SetValues | 'setType'>(k: K): (typeof row)[K] =>
      patch[k] !== undefined ? (patch[k] as (typeof row)[K]) : row[k];
    tx.update(workoutSets)
      .set({
        kg: pick('kg'),
        reps: pick('reps'),
        rpe: pick('rpe'),
        durationSec: pick('durationSec'),
        distanceM: pick('distanceM'),
        setType: pick('setType'),
        updatedAt: now,
      })
      .where(eq(workoutSets.id, setId))
      .run();
    // A completed set's stored PRs depend on its values and type, so recompute them.
    if (row.completed) recomputePrsWith(tx, we.exerciseId, now);
    touchWorkout(tx, we.workoutId, now);
  });
}

/**
 * Edits a set in a finished workout (values and set type). updateSet recomputes the PRs of
 * every set of the exercise, so later sets are corrected too. Refuses an active workout.
 */
export function editFinishedSet(db: Db, setId: string, patch: Partial<SetValues & { setType: SetType }>): void {
  const row = setRow(db, setId);
  const we = exerciseRow(db, row.workoutExerciseId);
  const w = workoutRow(db, we.workoutId);
  if (!w || w.finishedAt === null) throw new Error('workout is not finished');
  updateSet(db, setId, patch);
}

export function completeSet(db: Db, setId: string, now: number): WSet {
  return db.transaction((tx) => {
    const row = setRow(tx, setId);
    const we = exerciseRow(tx, row.workoutExerciseId);
    const exercise = getExercise(tx, we.exerciseId);
    if (!exercise) throw new Error(`Exercise missing: ${we.exerciseId}`);

    let prs: PrKind[] = [];
    if (row.setType !== 'warmup') {
      let bests: Bests = EMPTY_BESTS;
      for (const prior of priorCompletedSets(tx, we.exerciseId, we.workoutId, now, setId)) {
        bests = applyToBests(exercise.type, prior, bests);
      }
      prs = detectPrs(exercise.type, valuesOf(row), bests);
    }

    tx.update(workoutSets)
      .set({ completed: true, completedAt: now, prs, updatedAt: now })
      .where(eq(workoutSets.id, setId))
      .run();
    touchWorkout(tx, we.workoutId, now);
    return toWSet(setRow(tx, setId));
  });
}

export function uncompleteSet(db: Db, setId: string): void {
  db.transaction((tx) => {
    const now = Date.now();
    const row = setRow(tx, setId);
    const we = exerciseRow(tx, row.workoutExerciseId);
    tx.update(workoutSets)
      .set({ completed: false, completedAt: null, prs: [], updatedAt: now })
      .where(eq(workoutSets.id, setId))
      .run();
    // Later completed sets may have been PRs only because of this set.
    recomputePrsWith(tx, we.exerciseId, now);
    touchWorkout(tx, we.workoutId, now);
  });
}

/**
 * Finishes an active workout. Sets never completed are dropped, exercises left with no sets
 * are dropped, and a workout with nothing completed is deleted.
 */
export function finishWorkout(db: Db, id: string, now: number): void {
  db.transaction((tx) => {
    const w = workoutRow(tx, id);
    if (!w) throw new Error(`Workout not found: ${id}`);
    if (w.finishedAt !== null) throw new Error('workout already finished');

    for (const we of exerciseRowsOf(tx, id)) {
      tx.delete(workoutSets)
        .where(and(eq(workoutSets.workoutExerciseId, we.id), eq(workoutSets.completed, false)))
        .run();
      renumberSets(tx, we.id, now);
      if (setRowsOf(tx, we.id).length === 0) {
        tx.delete(workoutExercises).where(eq(workoutExercises.id, we.id)).run();
      }
    }
    renumberExercises(tx, id, now);

    const remaining = exerciseRowsOf(tx, id).reduce((n, we) => n + setRowsOf(tx, we.id).length, 0);
    if (remaining === 0) {
      tx.delete(workouts).where(eq(workouts.id, id)).run();
      return;
    }
    tx.update(workouts).set({ finishedAt: now, updatedAt: now }).where(eq(workouts.id, id)).run();
  });
}

/** Hard-deletes an active workout. Finished workouts go through deleteWorkout. */
export function discardWorkout(db: Db, id: string): void {
  const w = workoutRow(db, id);
  if (!w) throw new Error(`Workout not found: ${id}`);
  if (w.finishedAt !== null) throw new Error('cannot discard a finished workout; use deleteWorkout');
  db.delete(workouts).where(eq(workouts.id, id)).run();
}

/**
 * Hard delete with cascade. Every exercise the workout contained has its PRs recomputed,
 * since later sets may have been PRs only against this workout's sets.
 */
export function deleteWorkout(db: Db, id: string): void {
  db.transaction((tx) => {
    const now = Date.now();
    const exerciseIds = [...new Set(exerciseRowsOf(tx, id).map((r) => r.exerciseId))];
    tx.delete(workouts).where(eq(workouts.id, id)).run();
    for (const exerciseId of exerciseIds) recomputePrsWith(tx, exerciseId, now);
  });
}

/**
 * Working (non-warm-up) sets of the most recent finished workout that contains this exercise
 * (other than `excludeWorkoutId`), in position order. Indexed by working ordinal: an entry is
 * null when that set was not completed. Warm-ups are left out entirely.
 */
export function lastSessionSets(db: Db, exerciseId: string, excludeWorkoutId?: string): (SetValues | null)[] {
  return latestSessionSets(db, exerciseId, excludeWorkoutId ? [ne(workouts.id, excludeWorkoutId)] : []);
}

/**
 * The session before `workoutId`: like lastSessionSets, but only sessions finished before this
 * workout started. A finished workout's PREV column then never reads a later session.
 */
export function previousSessionSets(db: Db, exerciseId: string, workoutId: string): (SetValues | null)[] {
  const w = workoutRow(db, workoutId);
  if (!w) return [];
  return latestSessionSets(db, exerciseId, [ne(workouts.id, workoutId), lte(workouts.finishedAt, w.startedAt)]);
}

function latestSessionSets(db: Db, exerciseId: string, extra: SQL[]): (SetValues | null)[] {
  const conditions: SQL[] = [isNotNull(workouts.finishedAt), eq(workoutExercises.exerciseId, exerciseId), ...extra];
  const we = db
    .select({ id: workoutExercises.id })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(...conditions))
    .orderBy(desc(workouts.finishedAt), asc(workoutExercises.position))
    .limit(1)
    .get();
  if (!we) return [];
  return setRowsOf(db, we.id)
    .filter((s) => s.setType !== 'warmup')
    .map((s) => (s.completed ? valuesOf(s) : null));
}

/**
 * Finished workouts, newest first, ordered by (startedAt, id). `before` is the startedAt of the last
 * row of the previous page; with `beforeId` it is a keyset cursor, so rows sharing a startedAt are
 * not skipped or repeated.
 */
export function listWorkouts(db: Db, limit: number, before?: number, beforeId?: string): Workout[] {
  const conditions: SQL[] = [isNotNull(workouts.finishedAt)];
  if (before !== undefined) {
    conditions.push(
      beforeId !== undefined
        ? or(lt(workouts.startedAt, before), and(eq(workouts.startedAt, before), lt(workouts.id, beforeId)))!
        : lt(workouts.startedAt, before),
    );
  }
  const rows = db
    .select()
    .from(workouts)
    .where(and(...conditions))
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .limit(limit)
    .all();
  return loadWorkouts(db, rows);
}

/**
 * Rewrites stored PRs for one exercise from its history, in completion order.
 * Covers finished workouts and the active workout; the active workout's sets come after
 * all finished ones. Warm-ups get no PRs. Only rows whose PRs change are written.
 */
export function recomputePrs(db: Db, exerciseId: string): void {
  db.transaction((tx) => recomputePrsWith(tx, exerciseId, Date.now()));
}

function recomputePrsWith(db: Db, exerciseId: string, now: number): void {
  const exercise = getExercise(db, exerciseId);
  if (!exercise) throw new Error(`Exercise not found: ${exerciseId}`);

  const found = db
    .select({ set: workoutSets, workoutId: workoutExercises.workoutId, finishedAt: workouts.finishedAt })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(and(eq(workoutExercises.exerciseId, exerciseId), eq(workoutSets.completed, true)))
    .all();
  // Finished workouts first (by completedAt), then the active workout (by completedAt).
  const rows = found.sort((a, b) => {
    const activeA = a.finishedAt === null ? 1 : 0;
    const activeB = b.finishedAt === null ? 1 : 0;
    if (activeA !== activeB) return activeA - activeB;
    return (a.set.completedAt ?? 0) - (b.set.completedAt ?? 0);
  });

  const scored = rows.filter((r) => r.set.setType !== 'warmup');
  const kinds = computePrsForHistory(exercise.type, scored.map((r) => valuesOf(r.set)));
  const next = new Map<string, PrKind[]>();
  scored.forEach((r, i) => next.set(r.set.id, kinds[i]));

  for (const { set, workoutId } of rows) {
    const prs = next.get(set.id) ?? [];
    if (sameKinds(prs, set.prs)) continue;
    db.update(workoutSets).set({ prs, updatedAt: now }).where(eq(workoutSets.id, set.id)).run();
    touchWorkout(db, workoutId, now);
  }
}

export function workoutStats(w: Workout): { volumeKg: number; sets: number; prs: number } {
  let volumeKg = 0;
  let sets = 0;
  let prs = 0;
  for (const ex of w.exercises) {
    for (const s of ex.sets) {
      if (!s.completed) continue;
      sets += 1;
      volumeKg += setVolumeKg(ex.exercise.type, s);
      if (s.prs.length > 0) prs += 1;
    }
  }
  return { volumeKg, sets, prs };
}
