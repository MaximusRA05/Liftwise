import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WorkoutScreen } from '../../app/workout';
import { DbProvider } from '../db/DbProvider';
import type { Db } from '../db/client';
import { listRoutines, routineFromWorkout } from '../db/repos/routines';
import { addExercise, addSet, completeSet, getWorkout, listWorkouts, startWorkout, updateSet } from '../db/repos/workouts';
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

afterEach(() => {
  jest.restoreAllMocks();
});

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

test('a double tap on Save as routine saves once', async () => {
  const db = await renderFinishable();
  const save = screen.getByLabelText('Save as routine');
  await fireEvent.press(save);
  await fireEvent.press(save);
  expect(routineFromWorkout).toHaveBeenCalledTimes(1);
  expect(listRoutines(db)).toHaveLength(1);
});

describe('finish with unlogged sets', () => {
  /** An active workout with one logged bench set and one unlogged set. Rendered, not finished. */
  async function renderWithUnlogged(): Promise<Db> {
    const db: Db = createTestDb();
    seedExercises(db);
    const w = startWorkout(db, { name: 'Push Day' }, 1000);
    const bench = addExercise(db, w.id, 'bench-press-barbell');
    updateSet(db, bench.sets[0].id, { kg: 80, reps: 8 });
    completeSet(db, bench.sets[0].id, 2000);
    addSet(db, bench.id);
    useWorkout.getState().load(db);
    await render(
      <DbProvider db={db}>
        <SafeAreaProvider initialMetrics={metrics}>
          <WorkoutScreen />
        </SafeAreaProvider>
      </DbProvider>,
    );
    return db;
  }

  /** Runs the button with the given label from the most recent Alert.alert call. */
  async function pressAlertButton(label: string) {
    const alert = jest.mocked(Alert.alert);
    const buttons = alert.mock.calls[alert.mock.calls.length - 1][2] ?? [];
    const button = buttons.find((b) => b.text === label);
    expect(button?.onPress).toBeDefined();
    await act(async () => {
      button?.onPress?.();
    });
  }

  test('asks first and names the unlogged sets', async () => {
    jest.spyOn(Alert, 'alert');
    await renderWithUnlogged();

    await fireEvent.press(screen.getByTestId('workout-finish'));

    expect(Alert.alert).toHaveBeenCalledWith(
      'Finish workout?',
      '1 set not logged will be dropped',
      expect.any(Array),
    );
    expect(useWorkout.getState().workout).not.toBeNull();
  });

  test('Keep logging leaves the workout open', async () => {
    jest.spyOn(Alert, 'alert');
    const db = await renderWithUnlogged();
    const id = useWorkout.getState().workout!.id;

    await fireEvent.press(screen.getByTestId('workout-finish'));
    const buttons = jest.mocked(Alert.alert).mock.calls[0][2] ?? [];
    expect(buttons.map((b) => b.text)).toEqual(['Keep logging', 'Finish']);

    expect(getWorkout(db, id)!.finishedAt).toBeNull();
    expect(useWorkout.getState().workout).not.toBeNull();
  });

  test('Finish drops the unlogged set and finishes', async () => {
    jest.spyOn(Alert, 'alert');
    const db = await renderWithUnlogged();
    const id = useWorkout.getState().workout!.id;

    await fireEvent.press(screen.getByTestId('workout-finish'));
    await pressAlertButton('Finish');

    const finished = getWorkout(db, id)!;
    expect(finished.finishedAt).not.toBeNull();
    expect(finished.exercises[0].sets).toHaveLength(1);
    expect(listWorkouts(db, 10)).toHaveLength(1);
  });
  test('with every set logged, finishing does not ask', async () => {
    jest.spyOn(Alert, 'alert');
    await renderFinishable();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
