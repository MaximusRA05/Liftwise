import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WorkoutScreen } from '../../app/workout';
import { DbProvider } from '../db/DbProvider';
import type { Db } from '../db/client';
import { listRoutines, routineFromWorkout } from '../db/repos/routines';
import { addExercise, completeSet, startWorkout, updateSet } from '../db/repos/workouts';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { useRest } from '../workout/restStore';
import { useWorkout } from '../workout/store';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  setNotificationChannelAsync: jest.fn(async () => null),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

// Records the order of the save and the navigation, so the tests can assert save → back.
const mockOrder: string[] = [];
jest.mock('../db/repos/routines', () => {
  const actual = jest.requireActual<typeof import('../db/repos/routines')>('../db/repos/routines');
  return {
    ...actual,
    routineFromWorkout: jest.fn((...args: Parameters<typeof actual.routineFromWorkout>) => {
      mockOrder.push('save');
      return actual.routineFromWorkout(...args);
    }),
  };
});

const mockRouter = {
  back: jest.fn(() => {
    mockOrder.push('back');
  }),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** A finished-to-be workout with one completed bench set, loaded into the store and rendered. */
async function renderFinishable(): Promise<Db> {
  const db: Db = createTestDb();
  seedExercises(db);
  const w = startWorkout(db, { name: 'Push Day' }, 1000);
  const bench = addExercise(db, w.id, 'bench-press-barbell');
  updateSet(db, bench.sets[0].id, { kg: 80, reps: 8 });
  completeSet(db, bench.sets[0].id, 2000);
  useWorkout.getState().load(db);
  await render(
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>
        <WorkoutScreen />
      </SafeAreaProvider>
    </DbProvider>,
  );
  await fireEvent.press(screen.getByTestId('workout-finish'));
  return db;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOrder.length = 0;
  useRest.setState({ endsAt: null, totalSec: 0, nextLabel: null, notificationId: null });
  useWorkout.setState({ workout: null, focus: null });
});

test('finishing a workout with logged sets offers to save it as a routine', async () => {
  const db = await renderFinishable();
  expect(mockRouter.back).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByLabelText('Save as routine'));

  const [routine] = listRoutines(db);
  expect(routine.name).toBe('Push Day');
  expect(routine.exercises[0].targets).toEqual([
    { setType: 'normal', kg: 80, reps: 8, rpe: null, durationSec: null, distanceM: null },
  ]);
});

test('Save as routine saves before leaving the screen', async () => {
  await renderFinishable();
  await fireEvent.press(screen.getByLabelText('Save as routine'));
  expect(mockOrder).toEqual(['save', 'back']);
});

test('a failed save stays on screen with the error and does not leave', async () => {
  await renderFinishable();
  (routineFromWorkout as jest.Mock).mockImplementationOnce(() => {
    throw new Error('disk full');
  });

  await fireEvent.press(screen.getByLabelText('Save as routine'));

  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(screen.getByText('Could not save the routine: disk full')).toBeTruthy();

  await fireEvent.press(screen.getByTestId('workout-back'));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

test('dismissing the summary leaves the screen without saving', async () => {
  const db = await renderFinishable();
  await fireEvent.press(screen.getByLabelText('Cancel'));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(routineFromWorkout).not.toHaveBeenCalled();
  expect(listRoutines(db)).toEqual([]);
});

test('Done leaves the screen without saving', async () => {
  const db = await renderFinishable();
  await fireEvent.press(screen.getByLabelText('Done'));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(listRoutines(db)).toEqual([]);
});
