import { eq } from 'drizzle-orm';
import { createTestDb } from '../testDb';
import { seedExercises } from '../seed';
import type { Db } from '../client';
import { routineExercises, routines, routineSets, workoutExercises } from '../schema';
import type { SetType, SetValues } from '../../domain/types';
import { getExercise } from './exercises';
import {
  deleteRoutine,
  getRoutine,
  listRoutines,
  reorderRoutines,
  routineDraft,
  routineFromWorkout,
  saveRoutine,
  type Routine,
  type RoutineExercise,
} from './routines';
import {
  addExercise,
  addSet,
  completeSet,
  finishWorkout,
  getActiveWorkout,
  getWorkout,
  removeSet,
  setSuperset,
  startWorkout,
  startWorkoutFromRoutine,
  updateSet,
} from './workouts';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'ds-0025';
const DIP = 'ds-0251';

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

function target(kg: number | null, reps: number | null, setType: SetType = 'normal'): SetValues & { setType: SetType } {
  return { kg, reps, rpe: null, durationSec: null, distanceM: null, setType };
}

function routineEx(
  db: Db,
  exerciseId: string,
  extra: Partial<Pick<RoutineExercise, 'supersetGroup' | 'restSec' | 'targets'>> = {},
): RoutineExercise {
  return {
    id: `local-${exerciseId}`,
    exercise: getExercise(db, exerciseId)!,
    position: 0,
    supersetGroup: extra.supersetGroup ?? null,
    restSec: extra.restSec ?? null,
    targets: extra.targets ?? [],
  };
}

/** Saves a "Push Day" with bench and dips in superset group A. Returns the saved routine. */
function pushDay(db: Db): Routine {
  return saveRoutine(db, {
    name: 'Push Day',
    exercises: [
      routineEx(db, BENCH, { supersetGroup: 'A', restSec: 90, targets: [target(80, 8), target(80, 6)] }),
      routineEx(db, DIP, { supersetGroup: 'A', targets: [target(null, 12)] }),
    ],
  });
}

describe('routine repository', () => {
  test('save then get round-trips groups, rest and targets', () => {
    const db = freshDb();
    const saved = pushDay(db);
    const got = getRoutine(db, saved.id);
    expect(got).not.toBeNull();
    expect(got!.name).toBe('Push Day');
    expect(got!.position).toBe(0);
    expect(got!.exercises.map((e) => e.exercise.id)).toEqual([BENCH, DIP]);
    expect(got!.exercises.map((e) => e.position)).toEqual([0, 1]);
    expect(got!.exercises[0]).toMatchObject({ supersetGroup: 'A', restSec: 90 });
    expect(got!.exercises[0].targets).toEqual([target(80, 8), target(80, 6)]);
    expect(got!.exercises[1]).toMatchObject({ supersetGroup: 'A', restSec: null });
    expect(got!.exercises[1].targets).toEqual([target(null, 12)]);
  });

  test('saving again replaces the children and removes the old ones', () => {
    const db = freshDb();
    const saved = pushDay(db);
    const before = db.select().from(routineExercises).where(eq(routineExercises.routineId, saved.id)).all();
    expect(before).toHaveLength(2);

    saveRoutine(db, {
      id: saved.id,
      name: 'Push A',
      exercises: [routineEx(db, DIP, { targets: [target(null, 10)] })],
    });

    const got = getRoutine(db, saved.id)!;
    expect(got.name).toBe('Push A');
    expect(got.exercises.map((e) => e.exercise.id)).toEqual([DIP]);
    expect(got.exercises[0].targets).toEqual([target(null, 10)]);
    // Old exercise rows and their set rows are gone, not just unlinked.
    expect(db.select().from(routineExercises).where(eq(routineExercises.routineId, saved.id)).all()).toHaveLength(1);
    expect(db.select().from(routineSets).all()).toHaveLength(1);
  });

  test('a group left with one member is cleared on save', () => {
    const db = freshDb();
    const saved = saveRoutine(db, {
      name: 'Lonely',
      exercises: [
        routineEx(db, BENCH, { supersetGroup: 'A' }),
        routineEx(db, DIP, { supersetGroup: null }),
      ],
    });
    expect(getRoutine(db, saved.id)!.exercises.map((e) => e.supersetGroup)).toEqual([null, null]);
  });

  test('routineFromWorkout copies completed sets as targets, plus group and rest', () => {
    const db = freshDb();
    const w = startWorkout(db, { name: 'Legs' }, 1000);
    const bench = addExercise(db, w.id, BENCH);
    updateSet(db, bench.sets[0].id, { kg: 100, reps: 5, setType: 'warmup' });
    completeSet(db, bench.sets[0].id, 2000);
    const second = addExercise(db, w.id, DIP);
    updateSet(db, second.sets[0].id, { reps: 12 });
    completeSet(db, second.sets[0].id, 3000);
    // Never completed, so it is dropped by finish and must not become a target.
    const extra = addExercise(db, w.id, 'ds-0043');
    expect(extra.sets).toHaveLength(1);
    finishWorkout(db, w.id, 4000);

    const routine = routineFromWorkout(db, w.id, 'Legs');
    expect(routine.name).toBe('Legs');
    expect(routine.exercises.map((e) => e.exercise.id)).toEqual([BENCH, DIP]);
    expect(routine.exercises[0].targets).toEqual([target(100, 5, 'warmup')]);
    expect(routine.exercises[1].targets).toEqual([target(null, 12)]);
    expect(routine.exercises[0].supersetGroup).toBeNull();
  });

  test('routineFromWorkout keeps superset groups and rest', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1000);
    const bench = addExercise(db, w.id, BENCH);
    completeSet(db, bench.sets[0].id, 2000);
    const dip = addExercise(db, w.id, DIP);
    completeSet(db, dip.sets[0].id, 2100);
    setSuperset(db, [bench.id, dip.id], 'A');
    db.update(workoutExercises).set({ restSec: 75 }).where(eq(workoutExercises.id, bench.id)).run();
    finishWorkout(db, w.id, 3000);

    const routine = routineFromWorkout(db, w.id, 'Grouped');
    expect(routine.exercises[0]).toMatchObject({ supersetGroup: 'A', restSec: 75 });
    expect(routine.exercises[1]).toMatchObject({ supersetGroup: 'A', restSec: null });
  });

  test('routineDraft keeps every exercise and set, logged or not, and saves as a routine', () => {
    const db = freshDb();
    const w = startWorkout(db, { name: 'Plan' }, 1000);
    const bench = addExercise(db, w.id, BENCH);
    updateSet(db, bench.sets[0].id, { kg: 80, reps: 8 });
    addSet(db, bench.id);
    const dip = addExercise(db, w.id, DIP);
    removeSet(db, dip.sets[0].id);

    // Taken before finish; finishing with nothing logged deletes the workout.
    const draft = routineDraft(getActiveWorkout(db)!, '  ');
    finishWorkout(db, w.id, 2000);
    expect(getWorkout(db, w.id)).toBeNull();

    const saved = getRoutine(db, saveRoutine(db, draft).id)!;
    expect(saved.name).toBe('Routine');
    expect(saved.exercises.map((e) => e.exercise.id)).toEqual([BENCH, DIP]);
    expect(saved.exercises[0].targets).toHaveLength(2);
    expect(saved.exercises[0].targets[0]).toMatchObject({ kg: 80, reps: 8 });
    expect(saved.exercises[1].targets).toEqual([]);
  });

  test('list is in position order and reorder changes it', () => {
    const db = freshDb();
    const a = saveRoutine(db, { name: 'A', exercises: [] });
    const b = saveRoutine(db, { name: 'B', exercises: [] });
    const c = saveRoutine(db, { name: 'C', exercises: [] });
    expect(listRoutines(db).map((r) => r.name)).toEqual(['A', 'B', 'C']);
    reorderRoutines(db, [c.id, a.id, b.id]);
    expect(listRoutines(db).map((r) => r.name)).toEqual(['C', 'A', 'B']);
    expect(listRoutines(db).map((r) => r.position)).toEqual([0, 1, 2]);
  });

  test('delete is soft: hides the routine but leaves workout history intact', () => {
    const db = freshDb();
    const routine = pushDay(db);
    const done = startWorkoutFromRoutine(db, routine.id, 3000);
    completeSet(db, done.exercises[0].sets[0].id, 3500);
    finishWorkout(db, done.id, 4000);
    expect(getWorkout(db, done.id)?.routineId).toBe(routine.id);

    deleteRoutine(db, routine.id);

    expect(listRoutines(db)).toEqual([]);
    expect(getRoutine(db, routine.id)).toBeNull();
    // The workout still points at the routine: history is not rewritten by a soft delete.
    expect(getWorkout(db, done.id)?.routineId).toBe(routine.id);
    // The row is still there (soft delete).
    const row = db.select().from(routines).where(eq(routines.id, routine.id)).get();
    expect(row?.deletedAt).not.toBeNull();
  });

  test('saving a deleted routine is refused', () => {
    const db = freshDb();
    const routine = pushDay(db);
    deleteRoutine(db, routine.id);
    expect(() => saveRoutine(db, { id: routine.id, name: 'x', exercises: [] })).toThrow('Routine not found');
  });
});

describe('starting a workout from a routine', () => {
  test('pre-fills from the routine targets when there is no history', () => {
    const db = freshDb();
    const routine = pushDay(db);
    const w = startWorkoutFromRoutine(db, routine.id, 1000);

    expect(w.routineId).toBe(routine.id);
    expect(w.name).toBe('Push Day');
    expect(w.exercises.map((e) => e.exercise.id)).toEqual([BENCH, DIP]);
    expect(w.exercises[0].sets).toHaveLength(2);
    expect(w.exercises[0].sets[0]).toMatchObject({ kg: 80, reps: 8, setType: 'normal', completed: false });
    expect(w.exercises[0].sets[1]).toMatchObject({ kg: 80, reps: 6, setType: 'normal' });
    expect(w.exercises[1].sets[0]).toMatchObject({ kg: null, reps: 12 });
  });

  test('copies groups and rest from the routine', () => {
    const db = freshDb();
    const routine = pushDay(db);
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    expect(w.exercises.map((e) => e.supersetGroup)).toEqual(['A', 'A']);
    expect(w.exercises.map((e) => e.restSec)).toEqual([90, null]);
  });

  test('last session wins over the routine targets when history exists', () => {
    const db = freshDb();
    // A finished bench session at 100 kg x 5 that is in the history for this exercise.
    const old = startWorkout(db, {}, 1000);
    const oldBench = addExercise(db, old.id, BENCH);
    updateSet(db, oldBench.sets[0].id, { kg: 100, reps: 5 });
    completeSet(db, oldBench.sets[0].id, 2000);
    finishWorkout(db, old.id, 2001);

    const routine = pushDay(db); // targets 80 x 8, 80 x 6
    const w = startWorkoutFromRoutine(db, routine.id, 3000);
    expect(w.exercises[0].sets[0]).toMatchObject({ kg: 100, reps: 5 });
    // Set 2 has no last-session match at its ordinal, so the routine target applies.
    expect(w.exercises[0].sets[1]).toMatchObject({ kg: 80, reps: 6 });
  });

  test('warm-up targets are skipped when indexing working targets', () => {
    const db = freshDb();
    const routine = saveRoutine(db, {
      name: 'Warm',
      exercises: [
        routineEx(db, BENCH, {
          targets: [target(40, 10, 'warmup'), target(90, 5), target(95, 3)],
        }),
      ],
    });
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    const sets = w.exercises[0].sets;
    expect(sets.map((s) => s.setType)).toEqual(['warmup', 'normal', 'normal']);
    // The warm-up keeps its own target values.
    expect(sets[0]).toMatchObject({ kg: 40, reps: 10 });
    // The first working set is working target 0 (90 x 5), not the warm-up.
    expect(sets[1]).toMatchObject({ kg: 90, reps: 5 });
    expect(sets[2]).toMatchObject({ kg: 95, reps: 3 });
  });

  test('set type copies the target', () => {
    const db = freshDb();
    const routine = saveRoutine(db, {
      name: 'Drops',
      exercises: [routineEx(db, BENCH, { targets: [target(80, 8), target(60, 10, 'drop')] })],
    });
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    expect(w.exercises[0].sets.map((s) => s.setType)).toEqual(['normal', 'drop']);
  });

  test('an exercise with no targets starts with one blank prefilled set', () => {
    const db = freshDb();
    const routine = saveRoutine(db, { name: 'Bare', exercises: [routineEx(db, BENCH)] });
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    expect(w.exercises[0].sets).toHaveLength(1);
    expect(w.exercises[0].sets[0]).toMatchObject({ kg: null, reps: null });
  });

  test('refuses while a workout is active', () => {
    const db = freshDb();
    const routine = pushDay(db);
    startWorkout(db, {}, 500);
    expect(() => startWorkoutFromRoutine(db, routine.id, 1000)).toThrow('active workout exists');
    expect(getActiveWorkout(db)?.exercises).toHaveLength(0);
  });

  test('Push Day: bench and dips in one superset, targets prefilled', () => {
    const db = freshDb();
    const routine = pushDay(db);
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    const [bench, dip] = w.exercises;
    expect(bench.supersetGroup).toBe('A');
    expect(dip.supersetGroup).toBe('A');
    expect(bench.sets[0]).toMatchObject({ kg: 80, reps: 8 });
    expect(dip.sets[0]).toMatchObject({ reps: 12 });
  });

  test('a routine set removed in the workout does not change the routine', () => {
    const db = freshDb();
    const routine = pushDay(db);
    const w = startWorkoutFromRoutine(db, routine.id, 1000);
    removeSet(db, w.exercises[0].sets[0].id);
    expect(getRoutine(db, routine.id)!.exercises[0].targets).toHaveLength(2);
  });
});
