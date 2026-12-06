import { createTestDb } from '../testDb';
import { eq } from 'drizzle-orm';
import { exercises } from '../schema';
import { seedExercises } from '../seed';
import seedJson from '../seed/exercises.json';
import { createExercise, deleteExercise, equipmentFor, getExercise, listExercises, muscleCounts } from './exercises';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const NEW_INPUT = {
  name: 'Cable Lateral Pull',
  type: 'weight_reps' as const,
  equipment: 'cable',
  muscle: 'back',
  restSec: null,
};

describe('exercise library', () => {
  test('seed is idempotent', () => {
    const db = createTestDb();
    seedExercises(db);
    seedExercises(db);
    expect(listExercises(db).length).toBeGreaterThanOrEqual(150);
    expect(listExercises(db)).toHaveLength(seedJson.length);
  });

  test('re-seeding keeps existing rows untouched', () => {
    const db = createTestDb();
    seedExercises(db);
    db.update(exercises).set({ createdAt: 1, updatedAt: 1 }).where(eq(exercises.id, 'ds-0043')).run();
    seedExercises(db);
    const row = getExercise(db, 'ds-0043');
    expect(row).not.toBeNull();
    const raw = db.select({ createdAt: exercises.createdAt }).from(exercises).where(eq(exercises.id, 'ds-0043')).get();
    expect(raw?.createdAt).toBe(1);
  });

  test('every type is seeded', () => {
    const db = createTestDb();
    seedExercises(db);
    const types = new Set(listExercises(db).map((e) => e.type));
    expect(types.size).toBe(6);
  });

  test('search is case-insensitive', () => {
    const db = createTestDb();
    seedExercises(db);
    expect(listExercises(db, { search: 'BENCH' }).length).toBeGreaterThan(0);
  });

  test('search treats % and _ literally', () => {
    const db = createTestDb();
    seedExercises(db);
    expect(listExercises(db, { search: '%' })).toEqual([]);
    const underscore = listExercises(db, { search: '_' });
    expect(underscore.length).toBeGreaterThan(0);
    expect(underscore.every((e) => e.name.includes('_'))).toBe(true);
  });

  test('muscle and equipment filters combine', () => {
    const db = createTestDb();
    seedExercises(db);
    const rows = listExercises(db, { muscle: 'legs', equipment: 'barbell' });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((e) => e.muscle === 'legs' && e.equipment === 'barbell')).toBe(true);
  });

  test('list is sorted by name, ignoring case', () => {
    const db = createTestDb();
    seedExercises(db);
    const names = listExercises(db).map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)));
  });

  test('override ids exist', () => {
    const db = createTestDb();
    seedExercises(db);
    for (const id of ['ds-0025', 'ds-0043', 'ds-0652', 'ds-0464', 'ds-0198']) {
      expect(getExercise(db, id)?.isCustom).toBe(false);
    }
  });

  test('deleted custom stays readable for history', () => {
    const db = createTestDb();
    seedExercises(db);
    const e = createExercise(db, NEW_INPUT);
    deleteExercise(db, e.id);
    expect(listExercises(db).find((x) => x.id === e.id)).toBeUndefined();
    expect(getExercise(db, e.id)?.name).toBe(e.name);
  });

  test('create sets custom flag, trims the name and rejects an empty name', () => {
    const db = createTestDb();
    const e = createExercise(db, { ...NEW_INPUT, name: '  Lateral Pull  ' });
    expect(e.isCustom).toBe(true);
    expect(e.name).toBe('Lateral Pull');
    expect(() => createExercise(db, { ...NEW_INPUT, name: '   ' })).toThrow();
  });

  test('seeded exercises cannot be deleted', () => {
    const db = createTestDb();
    seedExercises(db);
    expect(() => deleteExercise(db, 'ds-0043')).toThrow();
    expect(getExercise(db, 'ds-0043')).not.toBeNull();
  });
});

describe('picker helpers', () => {
  test('muscleCounts counts exercises per muscle and skips deleted ones', () => {
    const db = createTestDb();
    seedExercises(db);
    const counts = muscleCounts(db);
    const chest = seedJson.filter((e) => e.muscle === 'chest').length;
    expect(counts.chest).toBe(chest);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(seedJson.length);

    const custom = createExercise(db, { ...NEW_INPUT, muscle: 'chest' });
    expect(muscleCounts(db).chest).toBe(chest + 1);
    deleteExercise(db, custom.id);
    expect(muscleCounts(db).chest).toBe(chest);
  });

  test('equipmentFor lists the equipment a muscle uses, in EQUIPMENT order', () => {
    const db = createTestDb();
    seedExercises(db);
    const expected = [...new Set(seedJson.filter((e) => e.muscle === 'chest').map((e) => e.equipment))];
    const got = equipmentFor(db, 'chest');
    expect([...got].sort()).toEqual(expected.sort());
    expect(got[0]).toBe('barbell');
    expect(equipmentFor(db, 'no such muscle')).toEqual([]);
  });
});
