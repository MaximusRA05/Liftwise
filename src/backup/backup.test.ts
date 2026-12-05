import { createTestDb } from '../db/testDb';
import { seedExercises } from '../db/seed';
import type { Db } from '../db/client';
import { settings } from '../db/schema';
import { getSettings, updateSettings } from '../db/repos/settings';
import { addExercise, completeSet, finishWorkout, listWorkouts, startWorkout, updateSet } from '../db/repos/workouts';
import { buildBackup, parseBackup, type BackupV1 } from './format';
import { restoreBackup, ACTIVE_WORKOUT_RESTORE_MESSAGE } from './restore';
import { workoutsCsv, CSV_HEADER } from './csv';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'bench-press-barbell';
const KG_225_LB = 225 * 0.45359237;

/** A db with the seed exercises and one finished workout: bench 225 lb x 5 at 1 000 ms. */
function withOneWorkout(): Db {
  const db = createTestDb();
  seedExercises(db);
  const w = startWorkout(db, { name: 'Push, day' }, 1000);
  const we = addExercise(db, w.id, BENCH);
  updateSet(db, we.sets[0].id, { kg: KG_225_LB, reps: 5 });
  completeSet(db, we.sets[0].id, 2000);
  finishWorkout(db, w.id, 3000);
  return db;
}

function plain(data: BackupV1): unknown {
  return JSON.parse(JSON.stringify(data));
}

describe('backup format', () => {
  test('round-trip: restore into a fresh db gives the same backup', () => {
    const source = withOneWorkout();
    updateSettings(source, { unit: 'lb', haptics: false });
    const backup = buildBackup(source, 5000);

    const target = createTestDb();
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    restoreBackup(target, parsed.data);

    // A restore stamps every row with updatedAt = now so it wins on the next sync; compare without it.
    const noStamp = (d: BackupV1) =>
      JSON.parse(JSON.stringify(d), (k, v) => (k === 'updatedAt' ? undefined : v));
    expect(noStamp(buildBackup(target, 5000))).toEqual(noStamp(backup));
    expect(getSettings(target).unit).toBe('lb');
    expect(getSettings(target).haptics).toBe(false);
  });

  test('rejects unknown version without touching data', () => {
    const db = withOneWorkout();
    const r = parseBackup(JSON.stringify({ app: 'liftwise', version: 2 }));
    expect(r.ok).toBe(false);
    expect(listWorkouts(db, 10)).toHaveLength(1);
  });

  test('rejects malformed json', () => expect(parseBackup('{oops').ok).toBe(false));

  test('rejects a file from another app', () => {
    expect(parseBackup(JSON.stringify({ app: 'other', version: 1 })).ok).toBe(false);
  });

  test('rejects dangling foreign key', () => {
    const backup = buildBackup(withOneWorkout(), 5000);
    backup.workoutSets[0] = { ...backup.workoutSets[0], workoutExerciseId: 'missing' };
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
  });

  test('rejects a missing table', () => {
    const backup = plain(buildBackup(withOneWorkout(), 5000)) as Record<string, unknown>;
    delete backup.routines;
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  test('build leaves out the unfinished workout and its rows', () => {
    const db = withOneWorkout();
    const active = startWorkout(db, { name: 'Legs' }, 4000);
    addExercise(db, active.id, BENCH);
    const backup = buildBackup(db, 5000);
    expect(backup.workouts.map((w) => w.name)).toEqual(['Push, day']);
    expect(backup.workoutExercises.every((r) => r.workoutId !== active.id)).toBe(true);
  });

  test('build does not include internal settings keys', () => {
    const db = withOneWorkout();
    db.insert(settings).values({ key: 'activeRest', value: '{"endsAt":1}', updatedAt: 1 }).run();
    expect(Object.keys(buildBackup(db, 5000).settings).sort()).toEqual(['defaultRestSec', 'haptics', 'plateStepKg', 'unit']);
  });

  test('restore is refused while a workout is active and leaves data untouched', () => {
    const source = buildBackup(withOneWorkout(), 5000);
    const db = withOneWorkout();
    startWorkout(db, { name: 'Legs' }, 4000);
    expect(() => restoreBackup(db, source)).toThrow(ACTIVE_WORKOUT_RESTORE_MESSAGE);
    expect(listWorkouts(db, 10)).toHaveLength(1);
  });

  test('a failing insert rolls back the whole restore', () => {
    const backup = buildBackup(withOneWorkout(), 5000);
    backup.workoutSets[0] = { ...backup.workoutSets[0], createdAt: null } as unknown as BackupV1['workoutSets'][number];
    const db = createTestDb();
    seedExercises(db);
    const before = plain(buildBackup(db, 5000));
    expect(() => restoreBackup(db, backup)).toThrow();
    expect(plain(buildBackup(db, 5000))).toEqual(before);
  });

  test('restore keeps the internal activeRest row', () => {
    const db = withOneWorkout();
    const backup = buildBackup(withOneWorkout(), 5000);
    db.insert(settings).values({ key: 'activeRest', value: '{"endsAt":1}', updatedAt: 1 }).run();
    restoreBackup(db, backup);
    const row = db.select().from(settings).all().find((r) => r.key === 'activeRest');
    expect(row?.value).toBe('{"endsAt":1}');
  });
});

describe('workoutsCsv', () => {
  test('csv has header and kg to lb conversion', () => {
    const csv = workoutsCsv(withOneWorkout(), 'lb');
    expect(csv.split('\n')[0]).toBe(CSV_HEADER);
    expect(csv.split('\n')[1]).toContain(',225,');
  });

  test('one row per completed set, with quoted names and kg kept for kg', () => {
    const lines = workoutsCsv(withOneWorkout(), 'kg').trim().split('\n');
    expect(lines).toHaveLength(2);
    const d = new Date(1000);
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(lines[1]).toBe(`${local},"Push, day",Bench Press (Barbell),1,normal,102.06,5,,,`);
  });
});

describe('parseBackup row validation', () => {
  /** Parsed backup JSON from a db with one finished workout, for editing in a test. */
  function editable(): Record<string, any> {
    return plain(buildBackup(withOneWorkout(), 5000)) as Record<string, any>;
  }

  test('rejects an unfinished workout and leaves data untouched', () => {
    const db = withOneWorkout();
    const before = plain(buildBackup(db, 5000));
    const backup = editable();
    backup.workouts[0].finishedAt = null;

    const r = parseBackup(JSON.stringify(backup));

    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/unfinished/);
    expect(listWorkouts(db, 10)).toHaveLength(1);
    expect(plain(buildBackup(db, 5000))).toEqual(before);
  });

  test('rejects a string where a number belongs', () => {
    const backup = editable();
    backup.workoutSets[0].kg = '100';
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/kg/);
  });

  test('rejects a string timestamp', () => {
    const backup = editable();
    backup.workouts[0].startedAt = '1000';
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  test('rejects null where the column is not nullable', () => {
    const backup = editable();
    backup.workoutSets[0].createdAt = null;
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  test('rejects a non-boolean completed flag', () => {
    const backup = editable();
    backup.workoutSets[0].completed = 1;
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  test('rejects an unknown exercise type and leaves data untouched', () => {
    const db = withOneWorkout();
    const before = plain(buildBackup(db, 5000));
    const backup = editable();
    backup.exercises[0].type = 'weights';

    const r = parseBackup(JSON.stringify(backup));

    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/type/);
    expect(plain(buildBackup(db, 5000))).toEqual(before);
  });

  test('rejects an unknown setType and leaves data untouched', () => {
    const db = withOneWorkout();
    const before = plain(buildBackup(db, 5000));
    const backup = editable();
    backup.workoutSets[0].setType = 'giant';

    const r = parseBackup(JSON.stringify(backup));

    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/setType/);
    expect(plain(buildBackup(db, 5000))).toEqual(before);
  });

  test('rejects an unknown PR kind in prs', () => {
    const backup = editable();
    backup.workoutSets[0].prs = ['heaviest', 'mostWeight'];
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/prs/);
  });

  test('a clean backup still passes', () => {
    expect(parseBackup(JSON.stringify(editable())).ok).toBe(true);
  });
});
