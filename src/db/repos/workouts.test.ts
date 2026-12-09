import { eq } from 'drizzle-orm';
import { createTestDb } from '../testDb';
import { seedExercises } from '../seed';
import type { Db } from '../client';
import { workoutSets } from '../schema';
import {
  addExercise,
  addSet,
  completeSet,
  deleteWorkout,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  getWorkout,
  lastSessionSets,
  listWorkouts,
  recomputePrs,
  removeExercise,
  removeSet,
  restoreSet,
  setSuperset,
  startWorkout,
  uncompleteSet,
  updateSet,
  workoutStats,
} from './workouts';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'ds-0025';

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

/** Starts, logs one bench set, completes it and finishes the workout. Returns the workout id. */
function doneBench(db: Db, startedAt: number, kg: number, reps: number, completedAt: number): string {
  const w = startWorkout(db, {}, startedAt);
  const we = addExercise(db, w.id, BENCH);
  updateSet(db, we.sets[0].id, { kg, reps });
  completeSet(db, we.sets[0].id, completedAt);
  finishWorkout(db, w.id, completedAt + 1);
  return w.id;
}

describe('workout repository', () => {
  test('addExercise pre-fills from last session', () => {
    const db = freshDb();
    doneBench(db, 1000, 80, 8, 2000);
    const w = startWorkout(db, {}, 4000);
    const we = addExercise(db, w.id, BENCH);
    expect(we.sets).toHaveLength(1);
    expect(we.sets[0]).toMatchObject({ kg: 80, reps: 8, rpe: null, completed: false, position: 0 });
  });

  test('completeSet flags PR against earlier workouts only', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 4000);
    const we = addExercise(db, w.id, BENCH);
    updateSet(db, we.sets[0].id, { kg: 110, reps: 5 });
    const first = completeSet(db, we.sets[0].id, 5000);
    expect(first.completed).toBe(true);
    expect(first.completedAt).toBe(5000);
    expect(first.prs).toContain('heaviest');
    expect(first.prs).toContain('e1rm');

    // Same load and reps as the set above, already in this workout: beats nothing.
    const second = addSet(db, we.id);
    expect(second).toMatchObject({ kg: 110, reps: 5 });
    expect(completeSet(db, second.id, 6000).prs).toEqual([]);
  });

  test('warm-up sets never PR', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 4000);
    const we = addExercise(db, w.id, BENCH);
    updateSet(db, we.sets[0].id, { kg: 200, reps: 1, setType: 'warmup' });
    expect(completeSet(db, we.sets[0].id, 5000).prs).toEqual([]);

    // The 200 kg warm-up must not raise the bar: 110 kg is still the heaviest working set.
    const working = addSet(db, we.id);
    updateSet(db, working.id, { kg: 110, reps: 5, setType: 'normal' });
    expect(completeSet(db, working.id, 6000).prs).toContain('heaviest');
  });

  test('finish drops incomplete sets; empty workout is deleted', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1000);
    const we = addExercise(db, w.id, BENCH);
    completeSet(db, we.sets[0].id, 2000);
    addSet(db, we.id); // never completed
    addExercise(db, w.id, 'ds-0043'); // never completed, so its exercise is dropped too
    finishWorkout(db, w.id, 3000);

    const done = getWorkout(db, w.id);
    expect(done?.finishedAt).toBe(3000);
    expect(done?.exercises).toHaveLength(1);
    expect(done?.exercises[0].sets).toHaveLength(1);
    expect(done?.exercises[0].sets[0].completed).toBe(true);
    expect(getActiveWorkout(db)).toBeNull();

    const empty = startWorkout(db, {}, 4000);
    addExercise(db, empty.id, BENCH);
    finishWorkout(db, empty.id, 5000);
    expect(getWorkout(db, empty.id)).toBeNull();
  });

  test('only one active workout', () => {
    const db = freshDb();
    startWorkout(db, {}, 1);
    expect(() => startWorkout(db, {}, 2)).toThrow('active workout exists');
  });

  test('stats', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1000);
    const we = addExercise(db, w.id, BENCH);
    updateSet(db, we.sets[0].id, { kg: 80, reps: 8 });
    completeSet(db, we.sets[0].id, 2000);
    const second = addSet(db, we.id);
    updateSet(db, second.id, { kg: 82.5, reps: 8 });
    completeSet(db, second.id, 3000);
    addSet(db, we.id); // incomplete, dropped on finish
    finishWorkout(db, w.id, 4000);

    // 80x8 and 82.5x8 are the two completed sets; only the second beats an earlier set.
    expect(workoutStats(getWorkout(db, w.id)!)).toEqual({ volumeKg: 1300, sets: 2, prs: 1 });
  });

  test('uncompleteSet clears completed, completedAt and prs', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 4000);
    const we = addExercise(db, w.id, BENCH);
    updateSet(db, we.sets[0].id, { kg: 110, reps: 5 });
    expect(completeSet(db, we.sets[0].id, 5000).prs.length).toBeGreaterThan(0);

    uncompleteSet(db, we.sets[0].id);
    expect(getWorkout(db, w.id)!.exercises[0].sets[0]).toMatchObject({
      completed: false,
      completedAt: null,
      prs: [],
    });
  });

  test('lastSessionSets returns completed non-warm-up sets of the latest finished workout', () => {
    const db = freshDb();
    const older = doneBench(db, 1000, 80, 8, 2000);
    doneBench(db, 5000, 90, 3, 6000);
    expect(lastSessionSets(db, BENCH)).toEqual([expect.objectContaining({ kg: 90, reps: 3 })]);
    expect(lastSessionSets(db, BENCH, older)).toHaveLength(1);
    expect(lastSessionSets(db, BENCH, older)[0]).toMatchObject({ kg: 90, reps: 3 });
    expect(lastSessionSets(db, 'ds-0043')).toEqual([]);
  });

  test('prefill matches working sets by ordinal, so a warm-up does not shift the match', () => {
    const db = freshDb();
    const first = startWorkout(db, {}, 1000);
    const a = addExercise(db, first.id, BENCH);
    updateSet(db, a.sets[0].id, { kg: 40, reps: 10, setType: 'warmup' });
    completeSet(db, a.sets[0].id, 1100);
    const work = addSet(db, a.id);
    updateSet(db, work.id, { kg: 100, reps: 5 });
    completeSet(db, work.id, 1200);
    finishWorkout(db, first.id, 1300);

    const second = startWorkout(db, {}, 2000);
    const b = addExercise(db, second.id, BENCH);
    updateSet(db, b.sets[0].id, { kg: 40, reps: 10, setType: 'warmup' });
    // Working set #1 sits at position 1, after the warm-up. It must match last session's working #1.
    const next = addSet(db, b.id);
    expect(next.position).toBe(1);
    expect(next).toMatchObject({ kg: 100, reps: 5 });
  });

  test('listWorkouts returns finished workouts newest first with a before cursor', () => {
    const db = freshDb();
    const a = doneBench(db, 1000, 80, 8, 1500);
    const b = doneBench(db, 2000, 80, 8, 2500);
    const c = doneBench(db, 3000, 80, 8, 3500);
    startWorkout(db, {}, 4000); // active, so excluded
    expect(listWorkouts(db, 10).map((w) => w.id)).toEqual([c, b, a]);
    expect(listWorkouts(db, 2).map((w) => w.id)).toEqual([c, b]);
    expect(listWorkouts(db, 10, 3000).map((w) => w.id)).toEqual([b, a]);
  });

  test('removeExercise and removeSet re-number positions contiguously', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const first = addExercise(db, w.id, BENCH);
    addExercise(db, w.id, 'ds-0043');
    addExercise(db, w.id, 'ds-0652');
    removeExercise(db, first.id);
    const exercises = getWorkout(db, w.id)!.exercises;
    expect(exercises.map((e) => e.exercise.id)).toEqual(['ds-0043', 'ds-0652']);
    expect(exercises.map((e) => e.position)).toEqual([0, 1]);

    const squat = exercises[0];
    addSet(db, squat.id);
    addSet(db, squat.id);
    removeSet(db, squat.sets[0].id);
    expect(getWorkout(db, w.id)!.exercises[0].sets.map((s) => s.position)).toEqual([0, 1]);
  });

  test('setSuperset groups and ungroups exercises', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const a = addExercise(db, w.id, BENCH);
    const b = addExercise(db, w.id, 'ds-0652');
    setSuperset(db, [a.id, b.id], 'A');
    expect(getWorkout(db, w.id)!.exercises.map((e) => e.supersetGroup)).toEqual(['A', 'A']);
    setSuperset(db, [a.id, b.id], null);
    expect(getWorkout(db, w.id)!.exercises.map((e) => e.supersetGroup)).toEqual([null, null]);
  });

  test('setSuperset clears a group left with one member', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const a = addExercise(db, w.id, BENCH);
    const b = addExercise(db, w.id, 'ds-0652');
    const c = addExercise(db, w.id, 'ds-0464');
    setSuperset(db, [a.id, b.id], 'A');
    setSuperset(db, [b.id, c.id], 'B');
    expect(getWorkout(db, w.id)!.exercises.map((e) => e.supersetGroup)).toEqual([null, 'B', 'B']);
  });

  test('removeExercise clears a superset left with one member', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const a = addExercise(db, w.id, BENCH);
    const b = addExercise(db, w.id, 'ds-0652');
    setSuperset(db, [a.id, b.id], 'A');
    removeExercise(db, b.id);
    expect(getWorkout(db, w.id)!.exercises.map((e) => e.supersetGroup)).toEqual([null]);
  });

  test('discardWorkout removes an active workout and refuses a finished one', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    discardWorkout(db, w.id);
    expect(getActiveWorkout(db)).toBeNull();

    const finished = doneBench(db, 5000, 80, 8, 6000);
    expect(() => discardWorkout(db, finished)).toThrow();
    expect(getWorkout(db, finished)).not.toBeNull();
  });

  test('recomputePrs clears stale PRs after the PR-setting workout is deleted', () => {
    const db = freshDb();
    const first = doneBench(db, 1000, 100, 5, 2000);
    const second = doneBench(db, 4000, 110, 5, 5000);
    expect(getWorkout(db, second)!.exercises[0].sets[0].prs).toContain('heaviest');

    deleteWorkout(db, first);
    recomputePrs(db, BENCH);
    expect(getWorkout(db, second)!.exercises[0].sets[0].prs).toEqual([]);
  });

  test('editing a completed set in the active workout recomputes its PRs', () => {
    const db = freshDb();
    doneBench(db, 1000, 80, 8, 2000);
    const w = startWorkout(db, {}, 3000);
    const we = addExercise(db, w.id, BENCH);
    const setId = we.sets[0].id;
    expect(completeSet(db, setId, 4000).prs).toEqual([]);

    updateSet(db, setId, { kg: 90, reps: 8 });
    expect(getWorkout(db, w.id)!.exercises[0].sets[0].prs).toContain('heaviest');
  });

  test('uncompleting a PR set gives a later completed set in the same workout the PR', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 3000);
    const we = addExercise(db, w.id, BENCH);
    const first = we.sets[0].id;
    updateSet(db, first, { kg: 110, reps: 5 });
    expect(completeSet(db, first, 4000).prs).toContain('heaviest');

    const second = addSet(db, we.id); // prefilled 110x5 from the set above
    expect(completeSet(db, second.id, 5000).prs).toEqual([]);

    uncompleteSet(db, first);
    expect(getWorkout(db, w.id)!.exercises[0].sets[1].prs).toContain('heaviest');
  });

  test('restoreSet puts the set back at its position with its id and renumbers the rest', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const we = addExercise(db, w.id, BENCH);
    addSet(db, we.id);
    addSet(db, we.id);
    const ids = getWorkout(db, w.id)!.exercises[0].sets.map((s) => s.id);
    updateSet(db, ids[1], { kg: 77, reps: 6, setType: 'drop' });
    const snap = removeSet(db, ids[1]);
    expect(getWorkout(db, w.id)!.exercises[0].sets.map((s) => s.id)).toEqual([ids[0], ids[2]]);

    restoreSet(db, snap);
    const sets = getWorkout(db, w.id)!.exercises[0].sets;
    expect(sets.map((s) => s.id)).toEqual(ids);
    expect(sets.map((s) => s.position)).toEqual([0, 1, 2]);
    expect(sets[1]).toMatchObject({ kg: 77, reps: 6, setType: 'drop', completed: false });
  });

  test('restoreSet recomputes PRs: a later set loses the PR the restored set holds', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 3000);
    const we = addExercise(db, w.id, BENCH);
    const first = we.sets[0].id;
    updateSet(db, first, { kg: 110, reps: 5 });
    completeSet(db, first, 4000);
    const second = addSet(db, we.id).id;
    completeSet(db, second, 5000);
    expect(getWorkout(db, w.id)!.exercises[0].sets[1].prs).toEqual([]);

    const snap = removeSet(db, first);
    expect(getWorkout(db, w.id)!.exercises[0].sets[0].prs).toContain('heaviest');

    restoreSet(db, snap);
    const sets = getWorkout(db, w.id)!.exercises[0].sets;
    expect(sets.map((s) => s.id)).toEqual([first, second]);
    expect(sets[0].prs).toContain('heaviest');
    expect(sets[0].completedAt).toBe(4000);
    expect(sets[1].prs).toEqual([]);
  });

  test('restoreSet restores an uncompleted set, ignores a set that exists and throws once the workout is gone', () => {
    const db = freshDb();
    const w = startWorkout(db, {}, 1);
    const we = addExercise(db, w.id, BENCH);
    const snap = removeSet(db, we.sets[0].id);
    expect(getWorkout(db, w.id)!.exercises[0].sets).toHaveLength(0);
    restoreSet(db, snap);
    restoreSet(db, snap);
    const sets = getWorkout(db, w.id)!.exercises[0].sets;
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ id: snap.id, completed: false, completedAt: null });

    const gone = removeSet(db, snap.id);
    discardWorkout(db, w.id);
    expect(() => restoreSet(db, gone)).toThrow();
  });

  test('recomputePrs gives warm-ups no PRs, even when stale PRs are stored', () => {
    const db = freshDb();
    doneBench(db, 1000, 100, 5, 2000);
    const w = startWorkout(db, {}, 4000);
    const we = addExercise(db, w.id, BENCH);
    updateSet(db, we.sets[0].id, { kg: 200, reps: 1, setType: 'warmup' });
    completeSet(db, we.sets[0].id, 3000);
    finishWorkout(db, w.id, 4500);
    db.update(workoutSets).set({ prs: ['heaviest'] }).where(eq(workoutSets.id, we.sets[0].id)).run();

    recomputePrs(db, BENCH);
    expect(getWorkout(db, w.id)!.exercises[0].sets[0].prs).toEqual([]);
  });
});
