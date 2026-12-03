import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TrainScreen from '../../app/(tabs)/index';
import type { Db } from '../db/client';
import { getExercise } from '../db/repos/exercises';
import { listRoutines, saveRoutine, type RoutineExercise } from '../db/repos/routines';
import { startWorkout } from '../db/repos/workouts';
import { DbProvider } from '../db/DbProvider';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { useWorkout } from '../workout/store';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(cb, []),
  useLocalSearchParams: () => ({}),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

function oneExercise(db: Db, exerciseId: string): RoutineExercise {
  return {
    id: exerciseId,
    exercise: getExercise(db, exerciseId)!,
    position: 0,
    supersetGroup: null,
    restSec: null,
    targets: [{ setType: 'normal', kg: 80, reps: 8, rpe: null, durationSec: null, distanceM: null }],
  };
}

async function renderTrain(db: Db) {
  return await render(
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>
        <TrainScreen />
      </SafeAreaProvider>
    </DbProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useWorkout.setState({ workout: null, focus: null });
});

describe('Train tab routine list', () => {
  test('lists routines and starts one, which opens the workout', async () => {
    const db = freshDb();
    const push = saveRoutine(db, { name: 'Push Day', exercises: [oneExercise(db, 'bench-press-barbell')] });
    await renderTrain(db);

    expect(screen.getByText('Push Day')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`routine-start-${push.id}`));

    expect(useWorkout.getState().workout?.routineId).toBe(push.id);
    expect(useWorkout.getState().workout?.exercises[0].sets[0]).toMatchObject({ kg: 80, reps: 8 });
    expect(mockRouter.push).toHaveBeenCalledWith('/workout');
  });

  test('Start is hidden while a workout is active', async () => {
    const db = freshDb();
    const push = saveRoutine(db, { name: 'Push Day', exercises: [] });
    startWorkout(db, {}, 1000);
    useWorkout.getState().load(db);
    await renderTrain(db);

    expect(screen.queryByTestId(`routine-start-${push.id}`)).toBeNull();
    expect(screen.getByTestId(`routine-edit-${push.id}`)).toBeTruthy();
  });

  test('move down reorders the list and saves the order', async () => {
    const db = freshDb();
    const a = saveRoutine(db, { name: 'A', exercises: [] });
    saveRoutine(db, { name: 'B', exercises: [] });
    await renderTrain(db);

    await fireEvent.press(screen.getByTestId(`routine-down-${a.id}`));

    expect(listRoutines(db).map((r) => r.name)).toEqual(['B', 'A']);
  });

  test('New routine opens the editor for a new routine', async () => {
    const db = freshDb();
    await renderTrain(db);
    await fireEvent.press(screen.getByTestId('routine-new'));
    expect(mockRouter.push).toHaveBeenCalledWith('/routine/new');
  });
});
