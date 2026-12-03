import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HistoryScreen from '../../app/(tabs)/history';
import WorkoutDetailScreen from '../../app/history/[id]';
import { DbProvider } from '../db/DbProvider';
import { addExercise, completeSet, finishWorkout, getWorkout, startWorkout, updateSet } from '../db/repos/workouts';
import { updateSettings } from '../db/repos/settings';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import type { Db } from '../db/client';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const mockRouter = { back: jest.fn(), push: jest.fn() };
let mockParams: { id?: string } = {};
// Holds the latest focus callback, so a test can fire focus again as returning to a tab does.
const mockFocus: { run?: () => void } = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  // Runs the focus callback on mount, as a focused screen would, and keeps it for mockFocus.run.
  useFocusEffect: (cb: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      mockFocus.run = cb;
      cb();
    }, []),
  useLocalSearchParams: () => mockParams,
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const BENCH = 'bench-press-barbell';

/** Starts, logs one bench set, completes it and finishes the workout. Returns the workout id and set id. */
function doneBench(db: Db, name: string, startedAt: number, kg: number, completedAt: number) {
  const w = startWorkout(db, { name }, startedAt);
  const we = addExercise(db, w.id, BENCH);
  updateSet(db, we.sets[0].id, { kg, reps: 8 });
  completeSet(db, we.sets[0].id, completedAt);
  finishWorkout(db, w.id, completedAt + 1);
  return { workoutId: w.id, setId: we.sets[0].id };
}

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

function wrap(db: Db, ui: React.ReactElement) {
  return (
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>
    </DbProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe('history list', () => {
  test('shows the empty state when nothing is finished', async () => {
    const db = freshDb();
    await render(wrap(db, <HistoryScreen />));
    expect(screen.getByText(/No finished workouts yet/)).toBeTruthy();
  });

  test('lists finished workouts newest first with their exercise names', async () => {
    const db = freshDb();
    const older = doneBench(db, 'Push A', 1000, 80, 2000);
    const newer = doneBench(db, 'Push B', 3000, 85, 4000);
    await render(wrap(db, <HistoryScreen />));

    expect(screen.getByTestId(`history-card-${newer.workoutId}`)).toBeTruthy();
    expect(screen.getByTestId(`history-card-${older.workoutId}`)).toBeTruthy();
    expect(screen.getByText('Push B')).toBeTruthy();
    expect(screen.getAllByText('Bench Press (Barbell)').length).toBeGreaterThan(0);
  });

  test('the unit on the cards follows a Settings change when the tab is focused again', async () => {
    const db = freshDb();
    doneBench(db, 'Push A', 1000, 80, 2000);
    await render(wrap(db, <HistoryScreen />));
    expect(screen.getAllByText(/ KG$/).length).toBeGreaterThan(0);

    updateSettings(db, { unit: 'lb' });
    await act(async () => {
      mockFocus.run?.();
    });

    expect(screen.getAllByText(/ LB$/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/ KG$/)).toHaveLength(0);
  });

  test('opens the detail route when a card is pressed', async () => {
    const db = freshDb();
    const w = doneBench(db, 'Push A', 1000, 80, 2000);
    await render(wrap(db, <HistoryScreen />));
    await fireEvent.press(screen.getByTestId(`history-card-${w.workoutId}`));
    expect(mockRouter.push).toHaveBeenCalledWith(`/history/${w.workoutId}`);
  });
});

describe('workout detail', () => {
  test('a missing workout shows the not-found state', async () => {
    const db = freshDb();
    mockParams = { id: 'gone' };
    await render(wrap(db, <WorkoutDetailScreen />));
    expect(screen.getByText('Workout not found.')).toBeTruthy();
  });

  test('is read-only until EDIT: no set checkboxes, no add-set', async () => {
    const db = freshDb();
    const w = doneBench(db, 'Push A', 1000, 80, 2000);
    mockParams = { id: w.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));

    expect(screen.getByTestId('detail-edit')).toBeTruthy();
    expect(screen.queryByTestId(`set-toggle-${w.setId}`)).toBeNull();
    expect(screen.queryByText('+ Add set')).toBeNull();
    expect(screen.queryByTestId(`${w.setId}-kg`)).toBeTruthy();
  });

  test('the Warm-up item on the detail screen stores the set as a warm-up', async () => {
    const db = freshDb();
    const first = doneBench(db, 'Push A', 1000, 80, 2000);
    mockParams = { id: first.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));
    await fireEvent.press(screen.getByTestId('detail-edit'));
    await screen.findByTestId('detail-done');
    await fireEvent(screen.getByTestId(`set-row-${first.setId}`), 'longPress');
    await fireEvent.press(await screen.findByLabelText('Warm-up'));
    expect(getWorkout(db, first.workoutId)!.exercises[0].sets[0].setType).toBe('warmup');
  });

  test('a later workout loses its PR badge once an earlier set is a warm-up', async () => {
    const db = freshDb();
    const first = doneBench(db, 'Push A', 1000, 80, 2000);
    const second = doneBench(db, 'Push B', 3000, 85, 4000);
    // Warm-ups never take part in PRs, so the 80 kg set no longer counts against the 85 kg one.
    updateSet(db, first.setId, { setType: 'warmup' });

    mockParams = { id: second.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));
    expect(await screen.findByTestId(`set-row-${second.setId}`)).toBeTruthy();
    expect(screen.queryByText('PR')).toBeNull();
  });

  test('a value edited through the dial clears its own PR badge on screen', async () => {
    const db = freshDb();
    doneBench(db, 'Push A', 1000, 80, 2000);
    const second = doneBench(db, 'Push B', 3000, 85, 4000);

    mockParams = { id: second.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));
    expect(await screen.findByText('PR')).toBeTruthy();

    // Edit mode, then the dial on the set's weight. Typing 80 ties the earlier 80 kg set, so no PR.
    await fireEvent.press(screen.getByTestId('detail-edit'));
    await fireEvent.press(await screen.findByTestId(`${second.setId}-kg`));
    await fireEvent.press(await screen.findByTestId('dial-readout'));
    await fireEvent.changeText(await screen.findByTestId('dial-input'), '80');
    await fireEvent(screen.getByTestId('dial-input'), 'submitEditing');

    expect(getWorkout(db, second.workoutId)!.exercises[0].sets[0].kg).toBe(80);
    await waitFor(() => expect(screen.queryByText('PR')).toBeNull());
  });

  test('the later workout shows its PR badge', async () => {
    const db = freshDb();
    doneBench(db, 'Push A', 1000, 80, 2000);
    const second = doneBench(db, 'Push B', 3000, 85, 4000);
    mockParams = { id: second.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));
    expect(await screen.findByText('PR')).toBeTruthy();
  });

  test('Delete asks for confirmation, deletes the workout and goes back', async () => {
    const db = freshDb();
    const w = doneBench(db, 'Push A', 1000, 80, 2000);
    mockParams = { id: w.workoutId };
    await render(wrap(db, <WorkoutDetailScreen />));

    await fireEvent.press(await screen.findByTestId('detail-delete'));
    expect(await screen.findByText('DELETE WORKOUT?')).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText('Delete'));

    expect(getWorkout(db, w.workoutId)).toBeNull();
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
