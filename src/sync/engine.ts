import { and, eq, gte, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  exercises,
  routineExercises,
  routineSets,
  routines,
  settings,
  syncTombstones,
  workoutExercises,
  workoutSets,
  workouts,
} from '../db/schema';
import {
  MAX_PUSH,
  SYNC_SETTING_KEYS,
  SYNC_TABLES,
  type SyncRequest,
  type SyncResponse,
  type SyncRow,
  type SyncTable,
  type SyncTombstone,
} from './protocol';
import { getSyncState, saveSyncState } from './state';

// Every synced table except settings has a text `id` primary key and an `updatedAt` column.
const ID_TABLES = {
  exercises,
  routines,
  routineExercises,
  routineSets,
  workouts,
  workoutExercises,
  workoutSets,
} as const;
type IdTable = keyof typeof ID_TABLES;

/** Foreign keys that must exist locally before a row can be inserted: [column, parent table, nullable]. */
const PARENTS: Partial<Record<IdTable, [string, IdTable, boolean][]>> = {
  routineExercises: [
    ['routineId', 'routines', false],
    ['exerciseId', 'exercises', false],
  ],
  routineSets: [['routineExerciseId', 'routineExercises', false]],
  workouts: [['routineId', 'routines', true]],
  workoutExercises: [
    ['workoutId', 'workouts', false],
    ['exerciseId', 'exercises', false],
  ],
  workoutSets: [['workoutExerciseId', 'workoutExercises', false]],
};

const isSyncSettingKey = (k: string) => (SYNC_SETTING_KEYS as readonly string[]).includes(k);
const isSyncTable = (t: string): t is SyncTable => (SYNC_TABLES as readonly string[]).includes(t);

/** Local rows and tombstones changed at or after `pushedAt`. */
export function collectChanges(db: Db, pushedAt: number): { rows: SyncRow[]; deletes: SyncTombstone[] } {
  const rows: SyncRow[] = [];
  for (const tbl of SYNC_TABLES) {
    if (tbl === 'settings') {
      const found = db
        .select()
        .from(settings)
        .where(and(inArray(settings.key, [...SYNC_SETTING_KEYS]), gte(settings.updatedAt, pushedAt)))
        .all();
      for (const r of found) rows.push({ tbl, id: r.key, updatedAt: r.updatedAt, data: r });
      continue;
    }
    const table = ID_TABLES[tbl];
    const found = db.select().from(table).where(gte(table.updatedAt, pushedAt)).all();
    for (const r of found) rows.push({ tbl, id: r.id, updatedAt: r.updatedAt, data: r });
  }
  const deletes = db
    .select()
    .from(syncTombstones)
    .where(gte(syncTombstones.deletedAt, pushedAt))
    .all()
    .filter((t): t is SyncTombstone => isSyncTable(t.tbl));
  return { rows, deletes };
}

const existsIn = (tx: Db, tbl: IdTable, id: string) => {
  const t = ID_TABLES[tbl];
  return tx.select({ id: t.id }).from(t).where(eq(t.id, id)).get() !== undefined;
};

const tombKey = (tbl: string, id: string) => `${tbl}\u0000${id}`;

export interface ApplyResult {
  /** Rows still waiting for a parent. They are kept in settings (`syncOrphans`) and retried on every apply. */
  orphans: SyncRow[];
  /** Rows or deletes that failed (for example a constraint violation) and were left out. */
  skipped: number;
}

export const SYNC_ORPHANS_KEY = 'syncOrphans';

function loadOrphans(db: Db): SyncRow[] {
  const row = db.select().from(settings).where(eq(settings.key, SYNC_ORPHANS_KEY)).get();
  if (!row) return [];
  try {
    const v = JSON.parse(row.value);
    return Array.isArray(v) ? (v as SyncRow[]) : [];
  } catch {
    return [];
  }
}

function saveOrphans(db: Db, orphans: SyncRow[]): void {
  if (orphans.length === 0) {
    db.delete(settings).where(eq(settings.key, SYNC_ORPHANS_KEY)).run();
    return;
  }
  const value = JSON.stringify(orphans);
  const now = Date.now();
  db.insert(settings)
    .values({ key: SYNC_ORPHANS_KEY, value, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } })
    .run();
}

/** Applies a server response in one transaction. See the design doc: last write wins, parents first. */
export function applyRemote(db: Db, res: Pick<SyncResponse, 'rows' | 'deletes'>): ApplyResult {
  const orphans: SyncRow[] = [];
  let skipped = 0;
  db.transaction((tx) => {
    // Earlier orphans are retried first. One is dropped when its tombstone arrives or a newer version of it arrives.
    const deleted = new Set(res.deletes.map((d) => tombKey(d.tbl, d.id)));
    const merged = new Map<string, SyncRow>();
    for (const o of [...loadOrphans(tx), ...res.rows]) {
      const k = tombKey(o.tbl, o.id);
      if (deleted.has(k)) continue;
      const cur = merged.get(k);
      if (!cur || o.updatedAt >= cur.updatedAt) merged.set(k, o);
    }
    const incoming = [...merged.values()];
    const tombs = new Map<string, number>();
    for (const t of tx.select().from(syncTombstones).all()) tombs.set(tombKey(t.tbl, t.id), t.deletedAt);

    const applyRow = (sp: typeof tx, tbl: SyncTable, row: SyncRow) => {
      const tomb = tombs.get(tombKey(tbl, row.id));
      if (tomb !== undefined && tomb > row.updatedAt) return;

      if (tbl === 'settings') {
        if (!isSyncSettingKey(row.id) || typeof row.data.value !== 'string') return;
        const local = sp.select().from(settings).where(eq(settings.key, row.id)).get();
        if (local && local.updatedAt > row.updatedAt) return;
        const value = row.data.value;
        sp.insert(settings)
          .values({ key: row.id, value, updatedAt: row.updatedAt })
          .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: row.updatedAt } })
          .run();
        return;
      }

      const table = ID_TABLES[tbl];
      const local = sp.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, row.id)).get();
      if (local && local.updatedAt > row.updatedAt) return;

      const data: Record<string, unknown> = { ...row.data, id: row.id, updatedAt: row.updatedAt };
      let orphan = false;
      for (const [col, parent, nullable] of PARENTS[tbl] ?? []) {
        const ref = data[col];
        if (ref === null || ref === undefined) {
          if (!nullable) orphan = true;
        } else if (!existsIn(sp, parent, String(ref))) {
          // A nullable link (workout -> routine) is dropped instead: the workout itself must not be lost.
          if (nullable) data[col] = null;
          else orphan = true;
        }
      }
      if (orphan) {
        orphans.push(row);
        return;
      }
      const { id: _id, ...rest } = data;
      // Not "insert or replace": replacing a parent would cascade-delete its children.
      sp.insert(table)
        .values(data as never)
        .onConflictDoUpdate({ target: table.id, set: rest as never })
        .run();
    };

    for (const tbl of SYNC_TABLES) {
      for (const row of incoming) {
        if (row.tbl !== tbl) continue;
        // Each row has its own savepoint, so one bad row cannot abort the page.
        const mark = orphans.length;
        try {
          tx.transaction((sp) => applyRow(sp, tbl, row));
        } catch {
          orphans.length = mark;
          skipped++;
        }
      }
    }

    // Delete wins: a deleted parent removes its children on every phone, even children edited later elsewhere.
    // Deleting rows here fires the delete triggers. Those tombstones describe the server's decision,
    // not a local one, so they are removed again below and never pushed back.
    const before = new Set(tombs.keys());
    for (const tbl of [...SYNC_TABLES].reverse()) {
      for (const del of res.deletes) {
        if (del.tbl !== tbl) continue;
        try {
          tx.transaction((sp) => {
            if (tbl === 'settings') {
              if (!isSyncSettingKey(del.id)) return;
              const local = sp.select().from(settings).where(eq(settings.key, del.id)).get();
              if (local && local.updatedAt <= del.deletedAt) sp.delete(settings).where(eq(settings.key, del.id)).run();
              return;
            }
            const table = ID_TABLES[tbl];
            const local = sp.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, del.id)).get();
            if (local && local.updatedAt <= del.deletedAt) sp.delete(table).where(eq(table.id, del.id)).run();
          });
        } catch {
          // A foreign key still points at this row, or the delete failed. Keep the row.
          skipped++;
        }
      }
    }
    for (const t of tx.select().from(syncTombstones).all()) {
      if (!before.has(tombKey(t.tbl, t.id))) {
        tx.delete(syncTombstones).where(and(eq(syncTombstones.tbl, t.tbl), eq(syncTombstones.id, t.id))).run();
      }
    }
    saveOrphans(tx, orphans);
  });
  return { orphans, skipped };
}

export type SyncTransport = (req: SyncRequest) => Promise<SyncResponse>;

/** One full sync: push local changes in batches, apply every response, then save the state. Throws on transport errors. */
export async function runSync(db: Db, transport: SyncTransport, now: () => number = Date.now): Promise<{ skipped: number }> {
  const state = getSyncState(db);
  const userId = state.userId;
  const startedAt = now();
  const { rows, deletes } = collectChanges(db, state.pushedAt);
  let since = state.since;
  let ri = 0;
  let di = 0;
  let skipped = 0;

  for (;;) {
    const batchRows = rows.slice(ri, ri + MAX_PUSH);
    ri += batchRows.length;
    const batchDeletes = deletes.slice(di, di + (MAX_PUSH - batchRows.length));
    di += batchDeletes.length;

    const res = await transport({ since, rows: batchRows, deletes: batchDeletes });
    // Orphans (parent not here yet) are kept in settings and retried by every applyRemote.
    skipped += applyRemote(db, { rows: res.rows, deletes: res.deletes }).skipped;
    since = res.rev;

    if (ri >= rows.length && di >= deletes.length && !res.more) break;
  }
  // The account may have changed while the requests were in flight: then this progress belongs to the old user.
  const current = getSyncState(db);
  if (current.userId === userId) saveSyncState(db, { ...current, since, pushedAt: startedAt });
  return { skipped };
}
