import { fireEvent, render, screen } from '@testing-library/react-native';
import { cancelScheduledNotificationAsync } from 'expo-notifications';
import React from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WorkoutScreen } from '../../app/workout';
import { DbProvider } from '../db/DbProvider';
import { getActiveRest } from '../db/repos/settings';
import { addExercise, startWorkout } from '../db/repos/workouts';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { useRest } from './restStore';
import { useWorkout } from './store';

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

const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const flush = () => new Promise((r) => setTimeout(r, 0));

/** A workout with one exercise and a rest running, with its notification scheduled. */
async function renderWithRest() {
  const db = createTestDb();
  seedExercises(db);
  const w = startWorkout(db, { name: 'Push Day' }, 1000);
  addExercise(db, w.id, 'bench-press-barbell');
  useWorkout.getState().load(db);
  useRest.getState().start(db, 120, Date.now());
  await flush();
  expect(useRest.getState().notificationId).toBe('notif-1');
  await render(
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>
        <WorkoutScreen />
      </SafeAreaProvider>
    </DbProvider>,
  );
  return db;
}

function expectRestEnded(db: ReturnType<typeof createTestDb>) {
  expect(useRest.getState().endsAt).toBeNull();
  expect(getActiveRest(db)).toBeNull();
  expect(cancelScheduledNotificationAsync).toHaveBeenCalledWith('notif-1');
}

beforeEach(() => {
  jest.clearAllMocks();
  useRest.setState({ endsAt: null, totalSec: 0, nextLabel: null, notificationId: null });
  useWorkout.setState({ workout: null, focus: null });
});

describe('workout screen ends the rest', () => {
  test('finish ends the rest, removes its row and cancels its notification', async () => {
    const db = await renderWithRest();
    // The rest's exercise has an unlogged set, so FINISH asks first. Confirm it.
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Finish')?.onPress?.();
    });
    fireEvent.press(screen.getByTestId('workout-finish'));
    alert.mockRestore();
    expect(mockRouter.back).toHaveBeenCalled();
    expectRestEnded(db);
  });

  test('discard ends the rest, removes its row and cancels its notification', async () => {
    const db = await renderWithRest();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Discard')?.onPress?.();
    });
    fireEvent.press(screen.getByTestId('workout-discard'));
    alert.mockRestore();
    expect(mockRouter.back).toHaveBeenCalled();
    expectRestEnded(db);
  });
});
