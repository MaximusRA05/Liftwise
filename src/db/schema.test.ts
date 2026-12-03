import { eq } from 'drizzle-orm';
import { createTestDb } from './testDb';
import {
  exercises,
  routines,
  routineExercises,
  routineSets,
  workoutExercises,
  workoutSets,
  workouts,
} from './schema';

const T = 1_700_000_000_000;

function seed() {
  const db = createTestDb();
  db.insert(exercises)
    .values({ id: 'ex1', name: 'Squat', type: 'weight_reps', equipment: 'barbell', muscle: 'legs', createdAt: T, updatedAt: T })
    .run();
  db.insert(routines).values({ id: 'r1', name: 'Day A', position: 0, createdAt: T, updatedAt: T }).run();
  db.insert(routineExercises)
    .values({ id: 're1', routineId: 'r1', exerciseId: 'ex1', position: 0, createdAt: T, updatedAt: T })
    .run();
  db.insert(routineSets)
    .values({ id: 'rs1', routineExerciseId: 're1', position: 0, setType: 'normal', createdAt: T, updatedAt: T })
    .run();
  db.insert(workouts).values({ id: 'w1', routineId: 'r1', name: 'Day A', startedAt: T, createdAt: T, updatedAt: T }).run();
  db.insert(workoutExercises)
    .values({ id: 'we1', workoutId: 'w1', exerciseId: 'ex1', position: 0, createdAt: T, updatedAt: T })
    .run();
  db.insert(workoutSets)
    .values({ id: 'ws1', workoutExerciseId: 'we1', position: 0, setType: 'normal', createdAt: T, updatedAt: T })
    .run();
  return db;
}

describe('schema cascades and foreign keys', () => {
  test('deleting a routine cascades to routineExercises and routineSets', () => {
    const db = seed();
    db.delete(routines).where(eq(routines.id, 'r1')).run();
    expect(db.select().from(routineExercises).all()).toHaveLength(0);
    expect(db.select().from(routineSets).all()).toHaveLength(0);
  });

  test('deleting a workout cascades to workoutExercises and workoutSets', () => {
    const db = seed();
    db.delete(workouts).where(eq(workouts.id, 'w1')).run();
    expect(db.select().from(workoutExercises).all()).toHaveLength(0);
    expect(db.select().from(workoutSets).all()).toHaveLength(0);
  });

  test('deleting a referenced exercise fails with an FK error', () => {
    const db = seed();
    expect(() => db.delete(exercises).where(eq(exercises.id, 'ex1')).run()).toThrow(/FOREIGN KEY/);
  });
});
