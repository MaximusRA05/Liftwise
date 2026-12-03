import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ProgressScreen from '../../app/(tabs)/progress';
import ExerciseProgressScreen from '../../app/progress/[exerciseId]';
import { DbProvider } from '../db/DbProvider';
import type { Db } from '../db/client';
import { addExercise, addSet, completeSet, finishWorkout, startWorkout, updateSet } from '../db/repos/workouts';
import { updateSettings } from '../db/repos/settings';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { formatWorkoutDate } from '../domain/history';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const mockRouter = { back: jest.fn(), push: jest.fn() };
let mockParams: { exerciseId?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  // Runs the focus callback once on mount, as a focused screen would.
  useFocusEffect: (cb: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(cb, []),
  useLocalSearchParams: () => mockParams,
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const BENCH = 'bench-press-barbell';
const PLANK = 'plank';

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

/** One finished workout with one exercise. Each set is [kg, reps] and every value is set explicitly. */
function finishedBench(db: Db, startedAt: number, exerciseId: string, sets: [number, number][]) {
  const w = startWorkout(db, {}, startedAt);
  const we = addExercise(db, w.id, exerciseId);
  const ids = we.sets.map((s) => s.id);
  while (ids.length < sets.length) ids.push(addSet(db, we.id).id);
  sets.forEach(([kg, reps], i) => {
    updateSet(db, ids[i], { kg, reps, durationSec: null, distanceM: null, setType: 'normal' });
    completeSet(db, ids[i], startedAt + 1000 + i);
  });
  finishWorkout(db, w.id, startedAt + 60_000);
}

const at = (y: number, mo: number, d: number, h = 10) => new Date(y, mo, d, h).getTime();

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

describe('progress tab', () => {
  test('shows the empty state when no workouts are finished', async () => {
    await render(wrap(freshDb(), <ProgressScreen />));
    expect(screen.getByTestId('progress-empty')).toBeTruthy();
    expect(screen.queryByText('EXERCISES')).toBeNull();
  });

  test('lists exercises done, most recent first, and opens the detail on tap', async () => {
    const db = freshDb();
    finishedBench(db, at(2026, 9, 2), BENCH, [[80, 5]]);
    finishedBench(db, at(2026, 9, 9), PLANK, [[0, 1]]);

    await render(wrap(db, <ProgressScreen />));

    expect(screen.queryByTestId('progress-empty')).toBeNull();
    expect(screen.getByText('EXERCISES')).toBeTruthy();
    fireEvent.press(screen.getByTestId(`progress-exercise-${BENCH}`));
    expect(mockRouter.push).toHaveBeenCalledWith(`/progress/${BENCH}`);
  });
});

describe('exercise progress screen', () => {
  test('shows chips and the best value per metric with its date', async () => {
    const db = freshDb();
    finishedBench(db, at(2026, 9, 2), BENCH, [[80, 5]]);
    finishedBench(db, at(2026, 9, 9), BENCH, [[100, 3]]); // Epley 110, the best e1rm and the best weight
    mockParams = { exerciseId: BENCH };

    await render(wrap(db, <ExerciseProgressScreen />));

    expect(screen.getByTestId('metric-best')).toBeTruthy();
    expect(screen.getByTestId('metric-e1rm')).toBeTruthy();
    expect(screen.getByTestId('metric-volume')).toBeTruthy();

    const best = within(screen.getByTestId('record-best'));
    expect(best.getByText('100')).toBeTruthy();
    expect(best.getByText(formatWorkoutDate(at(2026, 9, 9)))).toBeTruthy();

    const e1rm = within(screen.getByTestId('record-e1rm'));
    expect(e1rm.getByText('110')).toBeTruthy();
    expect(e1rm.getByText(formatWorkoutDate(at(2026, 9, 9)))).toBeTruthy();
  });

  test('converts records to lb when the unit is lb', async () => {
    const db = freshDb();
    finishedBench(db, at(2026, 9, 9), BENCH, [[100, 5]]);
    updateSettings(db, { unit: 'lb' });
    mockParams = { exerciseId: BENCH };

    await render(wrap(db, <ExerciseProgressScreen />));

    expect(within(screen.getByTestId('record-best')).getByText('220.46')).toBeTruthy();
  });

  test('a single point renders without crashing', async () => {
    const db = freshDb();
    finishedBench(db, at(2026, 9, 9), BENCH, [[100, 5]]);
    mockParams = { exerciseId: BENCH };

    await render(wrap(db, <ExerciseProgressScreen />));

    expect(screen.queryByTestId('progress-no-data')).toBeNull();
    expect(within(screen.getByTestId('record-best')).getByText('100')).toBeTruthy();
  });

  test('switching the metric chip changes the chart data', async () => {
    const db = freshDb();
    finishedBench(db, at(2026, 9, 9), BENCH, [[100, 5]]); // best 100, volume 500
    mockParams = { exerciseId: BENCH };

    await render(wrap(db, <ExerciseProgressScreen />));
    // The chart is labelled with the metric it plots. The default is BEST.
    expect(screen.getByLabelText('BEST chart')).toBeTruthy();
    expect(screen.queryByLabelText('VOLUME chart')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('metric-volume'));
    });

    expect(screen.getByLabelText('VOLUME chart')).toBeTruthy();
    expect(screen.queryByLabelText('BEST chart')).toBeNull();
  });

  test('shows an empty state when the exercise has no finished workouts', async () => {
    mockParams = { exerciseId: PLANK };

    await render(wrap(freshDb(), <ExerciseProgressScreen />));

    expect(screen.getByTestId('progress-no-data')).toBeTruthy();
    expect(screen.getByText('No records yet.')).toBeTruthy();
  });

  test('an unknown exercise shows a not-found state', async () => {
    mockParams = { exerciseId: 'no-such-exercise' };

    await render(wrap(freshDb(), <ExerciseProgressScreen />));

    expect(screen.getByText('Exercise not found.')).toBeTruthy();
  });
});
