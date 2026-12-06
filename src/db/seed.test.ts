import { eq } from 'drizzle-orm';
import { collectChanges } from '../sync/engine';
import type { Db } from './client';
import { createExercise, getExercise, listExercises } from './repos/exercises';
import { saveRoutine } from './repos/routines';
import { addExercise, startWorkout } from './repos/workouts';
import { exercises } from './schema';
import { hideUnusedLegacy, seedExercises } from './seed';
import legacyIds from './seed/legacyIds.json';
import { createTestDb } from './testDb';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const [UNUSED, IN_WORKOUT, IN_ROUTINE, EDITED] = legacyIds as string[];

function insertLegacy(db: Db, id: string, updatedAt = 0) {
  db.insert(exercises)
    .values({ id, name: `Legacy ${id}`, type: 'weight_reps', equipment: 'barbell', muscle: 'chest', isCustom: false, createdAt: 0, updatedAt })
    .run();
}

function legacyDb(): Db {
  const db = createTestDb();
  for (const id of [UNUSED, IN_WORKOUT, IN_ROUTINE]) insertLegacy(db, id);
  insertLegacy(db, EDITED, 5);
  return db;
}

describe('seed', () => {
  test('legacy ids are frozen and do not collide with the new library', () => {
    expect(legacyIds).toHaveLength(230);
    const db = createTestDb();
    seedExercises(db);
    const ids = new Set(listExercises(db).map((e) => e.id));
    expect(legacyIds.some((id) => ids.has(id as string))).toBe(false);
  });
});

describe('hideUnusedLegacy', () => {
  test('hides unreferenced legacy rows, keeps referenced and custom ones, hides edited unused ones too', () => {
    const db = legacyDb();
    const w = startWorkout(db, {}, 1000);
    addExercise(db, w.id, IN_WORKOUT);
    saveRoutine(db, {
      name: 'R',
      exercises: [{ id: 'x', exercise: getExercise(db, IN_ROUTINE)!, position: 0, supersetGroup: null, restSec: null, targets: [] }],
    });
    const custom = createExercise(db, { name: 'Mine', type: 'weight_reps', equipment: 'other', muscle: 'chest', restSec: null });

    seedExercises(db);

    const live = new Set(listExercises(db).map((e) => e.id));
    expect(live.has(UNUSED)).toBe(false);
    expect(live.has(IN_WORKOUT)).toBe(true);
    expect(live.has(IN_ROUTINE)).toBe(true);
    expect(live.has(EDITED)).toBe(false);
    expect(live.has(custom.id)).toBe(true);
    // A hidden row stays readable for history.
    expect(getExercise(db, UNUSED)?.name).toBe(`Legacy ${UNUSED}`);
  });

  test('second run changes nothing', () => {
    const db = legacyDb();
    expect(hideUnusedLegacy(db)).toBe(4);
    const before = db.select().from(exercises).all();
    expect(hideUnusedLegacy(db)).toBe(0);
    expect(db.select().from(exercises).all()).toEqual(before);
  });

  test('keeps a synced row updatedAt, so a later push does not carry the hide', () => {
    const db = legacyDb();
    hideUnusedLegacy(db);
    const edited = db.select().from(exercises).where(eq(exercises.id, EDITED)).get();
    expect(edited?.deletedAt).not.toBeNull();
    const pushed = collectChanges(db, (edited?.updatedAt ?? 0) + 1).rows.filter((r) => r.tbl === 'exercises').map((r) => r.id);
    expect(pushed).not.toContain(EDITED);
  });

  test('is never pushed by sync: updatedAt stays 0', () => {
    const db = legacyDb();
    hideUnusedLegacy(db);
    const hidden = db.select().from(exercises).where(eq(exercises.id, UNUSED)).get();
    expect(hidden?.deletedAt).not.toBeNull();
    expect(hidden?.updatedAt).toBe(0);
    const pushed = collectChanges(db, 1).rows.filter((r) => r.tbl === 'exercises').map((r) => r.id);
    expect(pushed).not.toContain(UNUSED);
  });

  test('a row that comes back from a pull is hidden again on the next launch', () => {
    const db = legacyDb();
    hideUnusedLegacy(db);
    db.update(exercises).set({ deletedAt: null }).where(eq(exercises.id, UNUSED)).run();
    expect(hideUnusedLegacy(db)).toBe(1);
  });
});
