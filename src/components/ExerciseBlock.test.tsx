import { render, screen } from '@testing-library/react-native';
import { DbProvider } from '../db/DbProvider';
import { seedExercises } from '../db/seed';
import { createTestDb } from '../db/testDb';
import { addExercise, getWorkout, setSuperset, startWorkout } from '../db/repos/workouts';
import { ExerciseBlock } from './ExerciseBlock';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

test('a superset group shows its SUPERSET label', async () => {
  const db = createTestDb();
  seedExercises(db);
  const w = startWorkout(db, { name: 'Push' }, 1000);
  const bench = addExercise(db, w.id, 'bench-press-barbell');
  const plank = addExercise(db, w.id, 'plank');
  setSuperset(db, [bench.id, plank.id], 'A');
  const wex = getWorkout(db, w.id)!.exercises[0];
  const noop = () => {};

  await render(
    <DbProvider db={db}>
      <ExerciseBlock
        wex={wex}
        unit="kg"
        workoutId={w.id}
        supersetLetter="A"
        editing={null}
        onPressField={noop}
        onToggle={noop}
        onLongPressSet={noop}
        onLongPressName={noop}
        onAddSet={noop}
      />
    </DbProvider>,
  );
  expect(screen.getByText('SUPERSET:[A]')).toBeTruthy();
});
