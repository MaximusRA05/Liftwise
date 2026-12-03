import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RoutineEditorScreen from '../../app/routine/[id]';
import type { Db } from '../db/client';
import { DbProvider } from '../db/DbProvider';
import { getRoutine, listRoutines, saveRoutine, type RoutineExercise } from '../db/repos/routines';
import { getExercise } from '../db/repos/exercises';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { usePickStore } from '../exercises/pickStore';
import { updateSettings } from '../db/repos/settings';
import { toKg } from '../domain/units';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const mockRouter = { back: jest.fn(), push: jest.fn() };
let mockParams: Record<string, string> = { id: 'new' };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(cb, []),
  useLocalSearchParams: () => mockParams,
}));

const BENCH = 'bench-press-barbell';
const DIP = 'dip';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

async function renderEditor(db: Db) {
  return await render(
    <DbProvider db={db}>
      <SafeAreaProvider initialMetrics={metrics}>
        <RoutineEditorScreen />
      </SafeAreaProvider>
    </DbProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  usePickStore.setState({ pick: null });
  mockParams = { id: 'new' };
});

describe('routine editor', () => {
  test('builds a Push Day superset with a target and saves it', async () => {
    const db = freshDb();
    // The picker hands back bench and dips; the editor adds them when it mounts.
    usePickStore.getState().setPick('routine-editor', [BENCH, DIP]);
    await renderEditor(db);

    await fireEvent.changeText(screen.getByTestId('routine-name'), 'Push Day');
    await fireEvent.press(screen.getAllByTestId(/^add-set-/)[0]);
    await fireEvent.changeText(screen.getAllByTestId(/^target-.*-0-kg$/)[0], '80');
    await fireEvent.changeText(screen.getAllByTestId(/^target-.*-0-reps$/)[0], '8');

    await fireEvent.press(screen.getAllByTestId(/^select-/)[0]);
    await fireEvent.press(screen.getAllByTestId(/^select-/)[1]);
    await fireEvent.press(screen.getByTestId('routine-superset'));
    await fireEvent.press(screen.getByTestId('routine-save'));

    const [routine] = listRoutines(db);
    expect(routine.name).toBe('Push Day');
    expect(routine.exercises.map((e) => e.exercise.id)).toEqual([BENCH, DIP]);
    expect(routine.exercises.map((e) => e.supersetGroup)).toEqual(['A', 'A']);
    expect(routine.exercises[0].targets).toEqual([
      { setType: 'normal', kg: 80, reps: 8, rpe: null, durationSec: null, distanceM: null },
    ]);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  test('a double tap on save creates one routine', async () => {
    const db = freshDb();
    await renderEditor(db);
    await fireEvent.changeText(screen.getByTestId('routine-name'), 'Push Day');

    await fireEvent.press(screen.getByTestId('routine-save'));
    await fireEvent.press(screen.getByTestId('routine-save'));

    expect(listRoutines(db)).toHaveLength(1);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  test('edits an existing routine and deletes it after confirming', async () => {
    const db = freshDb();
    const bench: RoutineExercise = {
      id: 'x',
      exercise: getExercise(db, BENCH)!,
      position: 0,
      supersetGroup: null,
      restSec: 90,
      targets: [],
    };
    const saved = saveRoutine(db, { name: 'Legs', exercises: [bench] });
    mockParams = { id: saved.id };
    await renderEditor(db);

    expect(screen.getByTestId('routine-name').props.value).toBe('Legs');
    expect(screen.getByTestId(`rest-${saved.exercises[0].id}`).props.value).toBe('90');

    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    });
    await fireEvent.press(screen.getByTestId('routine-delete'));
    alert.mockRestore();

    expect(listRoutines(db)).toEqual([]);
    expect(getRoutine(db, saved.id)).toBeNull();
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe('routine editor keeps stored values at full precision', () => {
  const DISTANCE = 'bicycling';

  test('saving without editing leaves kg (lb mode) and distance exactly as stored', async () => {
    const db = freshDb();
    updateSettings(db, { unit: 'lb' });
    const saved = saveRoutine(db, {
      name: 'Precise',
      exercises: [
        {
          id: 'a',
          exercise: getExercise(db, BENCH)!,
          position: 0,
          supersetGroup: null,
          restSec: null,
          targets: [{ setType: 'normal', kg: 102.0583, reps: 8, rpe: null, durationSec: null, distanceM: null }],
        },
        {
          id: 'b',
          exercise: getExercise(db, DISTANCE)!,
          position: 1,
          supersetGroup: null,
          restSec: null,
          targets: [{ setType: 'normal', kg: null, reps: null, rpe: null, durationSec: 1500, distanceM: 5123 }],
        },
      ],
    });
    mockParams = { id: saved.id };
    await renderEditor(db);

    await fireEvent.press(screen.getByTestId('routine-save'));

    const [routine] = listRoutines(db);
    expect(routine.exercises[0].targets[0].kg).toBe(102.0583);
    expect(routine.exercises[1].targets[0].distanceM).toBe(5123);
    expect(routine.exercises[1].targets[0].durationSec).toBe(1500);
  });

  test('editing a kg value in lb mode stores toKg(value, lb)', async () => {
    const db = freshDb();
    updateSettings(db, { unit: 'lb' });
    const saved = saveRoutine(db, {
      name: 'Edit',
      exercises: [
        {
          id: 'a',
          exercise: getExercise(db, BENCH)!,
          position: 0,
          supersetGroup: null,
          restSec: null,
          targets: [{ setType: 'normal', kg: 102.0583, reps: 8, rpe: null, durationSec: null, distanceM: null }],
        },
      ],
    });
    mockParams = { id: saved.id };
    await renderEditor(db);

    await fireEvent.changeText(screen.getAllByTestId(/^target-.*-0-kg$/)[0], '100');
    await fireEvent.press(screen.getByTestId('routine-save'));

    const [routine] = listRoutines(db);
    expect(routine.exercises[0].targets[0].kg).toBe(toKg(100, 'lb'));
    // An untouched field of the same set keeps its stored value.
    expect(routine.exercises[0].targets[0].reps).toBe(8);
  });
});
