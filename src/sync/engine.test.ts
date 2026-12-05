import { createTestDb } from '../db/testDb';
import { seedExercises } from '../db/seed';
import type { Db } from '../db/client';
import {
  exercises,
  routineExercises,
  routines,
  settings,
  syncTombstones,
  workoutExercises,
  workoutSets,
  workouts,
} from '../db/schema';
import { updateSettings } from '../db/repos/settings';
import { addExercise, addSet, completeSet, finishWorkout, removeSet, startWorkout, updateSet } from '../db/repos/workouts';
import { applyRemote, collectChanges, runSync } from './engine';
import { FakeServer } from './fakeServer';
import { MAX_PUSH, type SyncRow } from './protocol';
import { getSyncState, saveSyncState } from './state';
import { eq } from 'drizzle-orm';
import { buildBackup } from '../backup/format';
import { restoreBackup } from '../backup/restore';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'bench-press-barbell';

function exRow(id: string, updatedAt: number, name = 'X'): SyncRow {
  return {
    tbl: 'exercises',
    id,
    updatedAt,
    data: { id, name, type: 'weightReps', equipment: 'barbell', muscle: 'chest', isCustom: true, restSec: null, createdAt: 1, updatedAt, deletedAt: null },
  };
}
function routineRow(id: string, updatedAt: number): SyncRow {
  return { tbl: 'routines', id, updatedAt, data: { id, name: 'R', position: 0, createdAt: 1, updatedAt, deletedAt: null } };
}
function reRow(id: string, routineId: string, exerciseId: string, updatedAt: number): SyncRow {
  return {
    tbl: 'routineExercises',
    id,
    updatedAt,
    data: { id, routineId, exerciseId, position: 0, supersetGroup: null, restSec: null, createdAt: 1, updatedAt },
  };
}
const tombs = (db: Db) => db.select().from(syncTombstones).all();

function loggedWorkout(db: Db, at = 1000) {
  const w = startWorkout(db, { name: 'Push' }, at);
  const we = addExercise(db, w.id, BENCH);
  updateSet(db, we.sets[0].id, { kg: 100.123456789, reps: 5 });
  completeSet(db, we.sets[0].id, at + 1000);
  const s2 = addSet(db, we.id);
  updateSet(db, s2.id, { kg: 90, reps: 8 });
  completeSet(db, s2.id, at + 2000);
  finishWorkout(db, w.id, at + 3000);
  return { w, we, s2 };
}

describe('tombstone triggers', () => {
  test('a delete records a tombstone with a current timestamp, and an insert clears it', () => {
    const db = createTestDb();
    db.insert(routines).values({ id: 'r1', name: 'R', position: 0, createdAt: 1, updatedAt: 1 }).run();
    const before = Date.now();
    db.delete(routines).where(eq(routines.id, 'r1')).run();
    const t = tombs(db);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ tbl: 'routines', id: 'r1' });
    expect(Math.abs(t[0].deletedAt - before)).toBeLessThan(2000);
    expect(Number.isInteger(t[0].deletedAt)).toBe(true);
    db.insert(routines).values({ id: 'r1', name: 'R', position: 0, createdAt: 1, updatedAt: 1 }).run();
    expect(tombs(db)).toHaveLength(0);
  });

  test('deleting a workout tombstones its exercises and sets through the cascade', () => {
    const db = createTestDb();
    seedExercises(db);
    const { w, we, s2 } = loggedWorkout(db);
    db.delete(workouts).where(eq(workouts.id, w.id)).run();
    const keys = tombs(db).map((t) => `${t.tbl}:${t.id}`);
    expect(keys).toContain(`workouts:${w.id}`);
    expect(keys).toContain(`workoutExercises:${we.id}`);
    expect(keys).toContain(`workoutSets:${s2.id}`);
    expect(tombs(db).filter((t) => t.tbl === 'workoutSets')).toHaveLength(2);
  });

  test('only the four user settings are tombstoned', () => {
    const db = createTestDb();
    updateSettings(db, { unit: 'lb' });
    saveSyncState(db, { userId: 'u', since: 1, pushedAt: 1 });
    db.delete(settings).run();
    expect(tombs(db)).toEqual([expect.objectContaining({ tbl: 'settings', id: 'unit' })]);
  });
});

describe('collectChanges', () => {
  test('returns rows and tombstones at or after pushedAt, and only sync settings', () => {
    const db = createTestDb();
    db.insert(routines).values({ id: 'old', name: 'o', position: 0, createdAt: 1, updatedAt: 100 }).run();
    db.insert(routines).values({ id: 'new', name: 'n', position: 1, createdAt: 1, updatedAt: 200 }).run();
    db.insert(settings).values({ key: 'unit', value: '"lb"', updatedAt: 300 }).run();
    db.insert(settings).values({ key: 'activeRest', value: '{}', updatedAt: 300 }).run();
    saveSyncState(db, { userId: 'u', since: 0, pushedAt: 0 }, 300);
    const c = collectChanges(db, 200);
    expect(c.rows.map((r) => r.id).sort()).toEqual(['new', 'unit']);
    expect(c.rows.find((r) => r.tbl === 'settings')?.data).toMatchObject({ key: 'unit', value: '"lb"' });
    expect(collectChanges(db, 0).rows.map((r) => r.id)).not.toContain('sync');
    expect(collectChanges(db, 0).rows.map((r) => r.id)).not.toContain('activeRest');
    db.delete(routines).where(eq(routines.id, 'old')).run();
    expect(collectChanges(db, 0).deletes).toHaveLength(1);
    expect(collectChanges(db, Date.now() + 100000).deletes).toHaveLength(0);
  });
});

describe('applyRemote', () => {
  test('upserts parents before children whatever the order in the response', () => {
    const db = createTestDb();
    const res = applyRemote(db, {
      rows: [reRow('re1', 'r1', 'e1', 5), routineRow('r1', 5), exRow('e1', 5)],
      deletes: [],
    });
    expect(res.orphans).toEqual([]);
    expect(db.select().from(routineExercises).all()).toHaveLength(1);
  });

  test('skips an older row, applies a newer or equal one', () => {
    const db = createTestDb();
    applyRemote(db, { rows: [exRow('e1', 10, 'ten')], deletes: [] });
    applyRemote(db, { rows: [exRow('e1', 5, 'five')], deletes: [] });
    expect(db.select().from(exercises).get()?.name).toBe('ten');
    applyRemote(db, { rows: [exRow('e1', 10, 'ten again')], deletes: [] });
    expect(db.select().from(exercises).get()?.name).toBe('ten again');
  });

  test('round-trips booleans and JSON columns', () => {
    const db = createTestDb();
    seedExercises(db);
    const src = createTestDb();
    seedExercises(src);
    loggedWorkout(src);
    src.update(workoutSets).set({ prs: ['weight'] as never }).run();
    const { rows } = collectChanges(src, 0);
    const wire = JSON.parse(JSON.stringify(rows)) as SyncRow[];
    applyRemote(db, { rows: wire, deletes: [] });
    const set = db.select().from(workoutSets).all();
    expect(set).toHaveLength(2);
    expect(set[0].completed).toBe(true);
    expect(set[0].prs).toEqual(['weight']);
    expect(set[0].kg).toBe(100.123456789);
    expect(db.select().from(exercises).where(eq(exercises.id, BENCH)).get()?.isCustom).toBe(false);
  });

  test('a local tombstone newer than the incoming row wins; an older one does not', () => {
    const db = createTestDb();
    db.insert(routines).values({ id: 'r1', name: 'R', position: 0, createdAt: 1, updatedAt: 1 }).run();
    db.delete(routines).where(eq(routines.id, 'r1')).run();
    const deletedAt = tombs(db)[0].deletedAt;
    applyRemote(db, { rows: [routineRow('r1', deletedAt - 1)], deletes: [] });
    expect(db.select().from(routines).all()).toHaveLength(0);
    applyRemote(db, { rows: [routineRow('r1', deletedAt + 1)], deletes: [] });
    expect(db.select().from(routines).all()).toHaveLength(1);
    expect(tombs(db)).toHaveLength(0);
  });

  test('skips orphans, returns them, and does not abort the rest', () => {
    const db = createTestDb();
    const res = applyRemote(db, { rows: [reRow('re1', 'missing', 'e1', 5), exRow('e1', 5)], deletes: [] });
    expect(res.orphans.map((r) => r.id)).toEqual(['re1']);
    expect(db.select().from(exercises).all()).toHaveLength(1);
    expect(db.select().from(routineExercises).all()).toHaveLength(0);
  });

  test('a workout whose routine is missing is kept with routineId null', () => {
    const db = createTestDb();
    applyRemote(db, {
      rows: [{ tbl: 'workouts', id: 'w1', updatedAt: 5, data: { id: 'w1', routineId: 'gone', name: 'W', startedAt: 1, finishedAt: 2, note: '', createdAt: 1, updatedAt: 5 } }],
      deletes: [],
    });
    expect(db.select().from(workouts).get()?.routineId).toBeNull();
  });

  test('tombstones delete children first, only when the local row is not newer, and leave no tombstone behind', () => {
    const src = createTestDb();
    seedExercises(src);
    const { w, we, s2 } = loggedWorkout(src);
    const db = createTestDb();
    seedExercises(db);
    applyRemote(db, { rows: collectChanges(src, 0).rows, deletes: [] });
    expect(db.select().from(workoutSets).all()).toHaveLength(2);
    const local = db.select().from(workoutSets).where(eq(workoutSets.id, s2.id)).get()!;
    // The set is newer than the delete: it survives. The workout delete then cannot cascade it away.
    applyRemote(db, { rows: [], deletes: [{ tbl: 'workoutSets', id: s2.id, deletedAt: local.updatedAt - 1 }] });
    expect(db.select().from(workoutSets).all()).toHaveLength(2);
    applyRemote(db, {
      rows: [],
      deletes: [
        { tbl: 'workouts', id: w.id, deletedAt: 9e12 },
        { tbl: 'workoutExercises', id: we.id, deletedAt: 9e12 },
        { tbl: 'workoutSets', id: s2.id, deletedAt: 9e12 },
      ],
    });
    expect(db.select().from(workouts).all()).toHaveLength(0);
    expect(db.select().from(workoutExercises).all()).toHaveLength(0);
    expect(db.select().from(workoutSets).all()).toHaveLength(0);
    // Pulled deletes must never be pushed back.
    expect(tombs(db)).toHaveLength(0);
    expect(collectChanges(db, 0).deletes).toHaveLength(0);
  });

  test('keeps pre-existing local tombstones', () => {
    const db = createTestDb();
    db.insert(routines).values({ id: 'r1', name: 'R', position: 0, createdAt: 1, updatedAt: 1 }).run();
    db.delete(routines).where(eq(routines.id, 'r1')).run();
    applyRemote(db, { rows: [exRow('e1', 5)], deletes: [{ tbl: 'exercises', id: 'e1', deletedAt: 9e12 }] });
    expect(tombs(db).map((t) => t.id)).toEqual(['r1']);
  });
});

describe('runSync', () => {
  test('two phones converge through the server', async () => {
    const server = new FakeServer();
    const a = createTestDb();
    const b = createTestDb();
    seedExercises(a);
    seedExercises(b);
    const { w, we, s2 } = loggedWorkout(a);
    await runSync(a, server.handle);

    await runSync(b, server.handle);
    expect(b.select().from(workoutSets).all()).toHaveLength(2);
    expect(b.select().from(workouts).where(eq(workouts.id, w.id)).get()?.name).toBe('Push');
    expect(b.select().from(workoutSets).where(eq(workoutSets.id, s2.id)).get()?.completed).toBe(true);

    removeSet(b, s2.id);
    expect(b.select().from(workoutSets).all()).toHaveLength(1);
    await runSync(b, server.handle);

    await runSync(a, server.handle);
    expect(a.select().from(workoutSets).all()).toHaveLength(1);
    expect(a.select().from(workoutSets).where(eq(workoutSets.id, s2.id)).get()).toBeUndefined();
    expect(a.select().from(workoutExercises).where(eq(workoutExercises.id, we.id)).get()).toBeDefined();
    expect(tombs(a).filter((t) => t.id === s2.id)).toHaveLength(0);
  });

  test('a sync with nothing changed pushes nothing', async () => {
    const server = new FakeServer();
    const a = createTestDb();
    seedExercises(a);
    loggedWorkout(a);
    let t = Date.now() + 5000;
    await runSync(a, server.handle, () => t);
    expect(server.requests[0].rows.length).toBeGreaterThan(10);
    t += 1000;
    await runSync(a, server.handle, () => t);
    const last = server.requests[server.requests.length - 1];
    expect(last.rows).toHaveLength(0);
    expect(last.deletes).toHaveLength(0);
    expect(getSyncState(a).pushedAt).toBe(t);
  });

  test('batches pushes and pages pulls, and a child arriving before its parent is kept', async () => {
    const server = new FakeServer(2);
    const a = createTestDb();
    const b = createTestDb();
    seedExercises(a);
    loggedWorkout(a);
    await runSync(a, server.handle);
    expect(server.requests.every((r) => r.rows.length + r.deletes.length <= MAX_PUSH)).toBe(true);
    // Touch a parent last so it gets a higher rev than its children and lands on a later page.
    a.update(exercises).set({ name: 'Bench', updatedAt: Date.now() + 10 }).where(eq(exercises.id, BENCH)).run();
    await runSync(a, server.handle);
    await runSync(b, server.handle);
    expect(b.select().from(workoutSets).all()).toHaveLength(2);
    expect(b.select().from(workoutExercises).all()).toHaveLength(1);
  });

  test('state is unchanged when the transport fails', async () => {
    const a = createTestDb();
    saveSyncState(a, { userId: 'u', since: 7, pushedAt: 3 });
    await expect(runSync(a, async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    expect(getSyncState(a)).toEqual({ userId: 'u', since: 7, pushedAt: 3 });
  });

  test('a restore resets pushedAt but keeps since and userId', () => {
    const db = createTestDb();
    saveSyncState(db, { userId: 'u', since: 9, pushedAt: 500 });
    restoreBackup(db, buildBackup(db, 1));
    expect(getSyncState(db)).toEqual({ userId: 'u', since: 9, pushedAt: 0 });
  });
});

describe('review fixes', () => {
  test('a restore wins over server tombstones and reaches another phone', async () => {
    const server = new FakeServer();
    const a = createTestDb();
    const b = createTestDb();
    seedExercises(a);
    seedExercises(b);
    const { w } = loggedWorkout(a);
    await runSync(a, server.handle);
    const backup = buildBackup(a, Date.now());
    db_deleteWorkout(a, w.id);
    await runSync(a, server.handle);
    restoreBackup(a, backup);
    await runSync(a, server.handle);
    expect(a.select().from(workouts).where(eq(workouts.id, w.id)).get()).toBeDefined();
    await runSync(b, server.handle);
    expect(b.select().from(workouts).where(eq(workouts.id, w.id)).get()).toBeDefined();
    expect(b.select().from(workoutSets).all()).toHaveLength(2);
  });

  test('an orphan is kept until its parent arrives in a later sync', async () => {
    const db = createTestDb();
    const pages = [
      { rev: 1, more: false, rows: [reRow('re1', 'r1', 'e1', 5), exRow('e1', 5)], deletes: [] },
      { rev: 2, more: false, rows: [routineRow('r1', 5)], deletes: [] },
    ];
    await runSync(db, async () => pages.shift()!);
    expect(db.select().from(routineExercises).all()).toHaveLength(0);
    await runSync(db, async () => pages.shift()!);
    expect(db.select().from(routineExercises).all()).toHaveLength(1);
  });

  test('an orphan is dropped when its tombstone arrives', () => {
    const db = createTestDb();
    applyRemote(db, { rows: [reRow('re1', 'r1', 'e1', 5)], deletes: [] });
    applyRemote(db, { rows: [], deletes: [{ tbl: 'routineExercises', id: 're1', deletedAt: 9 }] });
    applyRemote(db, { rows: [routineRow('r1', 5), exRow('e1', 5)], deletes: [] });
    expect(db.select().from(routineExercises).all()).toHaveLength(0);
  });

  test('changing the user mid-sync keeps the new user state', async () => {
    const db = createTestDb();
    saveSyncState(db, { userId: 'old', since: 5, pushedAt: 5 });
    await runSync(db, async (req) => {
      saveSyncState(db, { userId: 'new', since: 0, pushedAt: 0 });
      return { rev: 99, more: false, rows: [], deletes: [] };
    });
    expect(getSyncState(db)).toEqual({ userId: 'new', since: 0, pushedAt: 0 });
  });

  test('a row that violates a column constraint is skipped and sync advances', async () => {
    const db = createTestDb();
    const bad = exRow('bad', 5);
    (bad.data as Record<string, unknown>).name = null;
    const res = applyRemote(db, { rows: [exRow('g1', 5), bad, exRow('g2', 5)], deletes: [] });
    expect(res.skipped).toBe(1);
    expect(db.select().from(exercises).all().map((e) => e.id).sort()).toEqual(['g1', 'g2']);
    const db2 = createTestDb();
    await runSync(db2, async () => ({ rev: 7, more: false, rows: [exRow('g1', 5), bad], deletes: [] }));
    expect(getSyncState(db2).since).toBe(7);
  });

  test('a tombstone is never older than the row it deletes', () => {
    const db = createTestDb();
    const future = Date.now() + 10_000_000;
    db.insert(routines).values({ id: 'r1', name: 'R', position: 0, createdAt: 1, updatedAt: future }).run();
    db.delete(routines).where(eq(routines.id, 'r1')).run();
    expect(tombs(db)[0].deletedAt).toBeGreaterThanOrEqual(future);
    saveSyncState(db, { userId: 'u', since: 0, pushedAt: 0 });
    db.insert(settings).values({ key: 'unit', value: '"lb"', updatedAt: future }).run();
    db.delete(settings).where(eq(settings.key, 'unit')).run();
    expect(tombs(db).find((t) => t.tbl === 'settings')!.deletedAt).toBeGreaterThanOrEqual(future);
  });

  test('seeded exercises are stamped 0 and never pushed', () => {
    const db = createTestDb();
    seedExercises(db);
    const all = db.select().from(exercises).all();
    expect(all.length).toBeGreaterThan(10);
    expect(all.every((e) => e.updatedAt === 0 && e.createdAt === 0)).toBe(true);
    expect(collectChanges(db, 1).rows.filter((r) => r.tbl === 'exercises')).toHaveLength(0);
  });
});

function db_deleteWorkout(db: Db, id: string) {
  db.delete(workouts).where(eq(workouts.id, id)).run();
}
