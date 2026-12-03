import { createTestDb } from '../testDb';
import { seedExercises } from '../seed';
import type { Db } from '../client';
import {
  addExercise,
  completeSet,
  deleteWorkout,
  editFinishedSet,
  finishWorkout,
  getWorkout,
  listWorkouts,
  previousSessionSets,
  removeSet,
  startWorkout,
  updateSet,
} from './workouts';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'bench-press-barbell';

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

/** Starts, logs one bench set, completes it and finishes the workout. Returns the workout id and set id. */
function doneBench(db: Db, startedAt: number, kg: number, reps: number, completedAt: number): { workoutId: string; setId: string } {
  const w = startWorkout(db, {}, startedAt);
  const we = addExercise(db, w.id, BENCH);
  updateSet(db, we.sets[0].id, { kg, reps });
  completeSet(db, we.sets[0].id, completedAt);
  finishWorkout(db, w.id, completedAt + 1);
  return { workoutId: w.id, setId: we.sets[0].id };
}

function setPrs(db: Db, workoutId: string) {
  return getWorkout(db, workoutId)!.exercises[0].sets[0].prs;
}

describe('editing and deleting finished workouts', () => {
  test('recomputes PRs after a past set is edited', () => {
    const db = freshDb();
    const w1 = doneBench(db, 1000, 80, 8, 2000);
    const w2 = doneBench(db, 3000, 85, 8, 4000);
    expect(setPrs(db, w2.workoutId)).toContain('heaviest');

    editFinishedSet(db, w1.setId, { kg: 90, reps: 8 });

    expect(setPrs(db, w2.workoutId)).not.toContain('heaviest');
    expect(setPrs(db, w1.workoutId)).toEqual([]);
  });

  test('deleting a workout restores PRs to later sets', () => {
    const db = freshDb();
    const w1 = doneBench(db, 1000, 90, 8, 2000);
    const w2 = doneBench(db, 3000, 85, 8, 4000);
    const w3 = doneBench(db, 5000, 88, 8, 6000);
    expect(setPrs(db, w3.workoutId)).not.toContain('heaviest');

    deleteWorkout(db, w1.workoutId);

    expect(setPrs(db, w2.workoutId)).toEqual([]);
    expect(setPrs(db, w3.workoutId)).toContain('heaviest');
  });

  test('removing a completed set from a finished workout recomputes PRs', () => {
    const db = freshDb();
    const w1 = doneBench(db, 1000, 80, 8, 2000);
    const w2 = doneBench(db, 3000, 85, 8, 4000);
    expect(setPrs(db, w2.workoutId)).toContain('heaviest');

    removeSet(db, w1.setId);

    expect(setPrs(db, w2.workoutId)).toEqual([]);
  });

  test('previousSessionSets for a past workout ignores later workouts', () => {
    const db = freshDb();
    doneBench(db, 1000, 80, 8, 2000);
    const middle = doneBench(db, 3000, 85, 8, 4000);
    doneBench(db, 5000, 90, 8, 6000);
    const we = getWorkout(db, middle.workoutId)!.exercises[0];
    expect(previousSessionSets(db, BENCH, middle.workoutId)).toEqual([expect.objectContaining({ kg: 80, reps: 8 })]);
    expect(we.sets[0].kg).toBe(85);
  });

  test('paging with a keyset cursor shows each workout once when startedAt ties', () => {
    const db = freshDb();
    // Three finished workouts sharing one startedAt. Each finishes before the next starts.
    const ids = [
      doneBench(db, 1000, 80, 8, 2000).workoutId,
      doneBench(db, 1000, 81, 8, 3000).workoutId,
      doneBench(db, 1000, 82, 8, 4000).workoutId,
    ];

    const first = listWorkouts(db, 2);
    expect(first).toHaveLength(2);
    const last = first[first.length - 1];
    const second = listWorkouts(db, 2, last.startedAt, last.id);

    const seen = [...first, ...second].map((w) => w.id);
    expect(seen.sort()).toEqual([...ids].sort());
  });

  test('editFinishedSet refuses a workout that is still active', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1000);
    const we = addExercise(db, w.id, BENCH);
    completeSet(db, we.sets[0].id, 2000);
    expect(() => editFinishedSet(db, we.sets[0].id, { kg: 100 })).toThrow('workout is not finished');
  });
});
