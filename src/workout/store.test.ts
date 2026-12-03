import { createTestDb } from '../db/testDb';
import { seedExercises } from '../db/seed';
import { addExercise, completeSet, getWorkout, startWorkout } from '../db/repos/workouts';
import { useWorkout } from './store';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

beforeEach(() => {
  useWorkout.setState({ workout: null, focus: null });
});

describe('live workout store', () => {
  test('resumes an unfinished workout after reload', () => {
    const db = createTestDb(); seedExercises(db);
    const w = startWorkout(db, { name: 'Push Day' }, 1000);
    const we = addExercise(db, w.id, 'bench-press-barbell');
    completeSet(db, we.sets[0].id, 2000);
    useWorkout.setState({ workout: null }); useWorkout.getState().load(db);
    expect(useWorkout.getState().workout?.exercises[0].sets[0].completed).toBe(true);
    expect(useWorkout.getState().workout?.startedAt).toBe(1000);
  });

  test('start loads the new workout with the default name', () => {
    const db = createTestDb(); seedExercises(db);
    useWorkout.getState().start(db, {});
    expect(useWorkout.getState().workout?.name).toBe('Workout');
    expect(useWorkout.getState().workout?.finishedAt).toBeNull();
  });

  test('start refuses while a workout is active', () => {
    const db = createTestDb(); seedExercises(db);
    useWorkout.getState().start(db, {});
    expect(() => useWorkout.getState().start(db, {})).toThrow('active workout exists');
  });

  test('act runs the repo call and reloads the active workout', () => {
    const db = createTestDb(); seedExercises(db);
    useWorkout.getState().start(db, {});
    const workoutId = useWorkout.getState().workout!.id;
    const we = useWorkout.getState().act(db, (d) => addExercise(d, workoutId, 'bench-press-barbell'));
    expect(we.exercise.id).toBe('bench-press-barbell');
    expect(useWorkout.getState().workout?.exercises).toHaveLength(1);
    expect(getWorkout(db, workoutId)?.exercises).toHaveLength(1);
  });

  test('focus is held in the store and can be cleared', () => {
    useWorkout.getState().setFocus({ exerciseId: 'ex-1', setId: 'set-1' });
    expect(useWorkout.getState().focus).toEqual({ exerciseId: 'ex-1', setId: 'set-1' });
    useWorkout.getState().setFocus(null);
    expect(useWorkout.getState().focus).toBeNull();
  });
});
