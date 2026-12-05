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

const tombKey = (tbl: string, id: string) => `${tbl}\u0000${id}`;

export interface ApplyResult {
  /** Rows left out because a parent is missing locally. They may be valid if the parent arrives in a later page. */
  orphans: SyncRow[];
}

/** Applies a server response in one transaction. See the design doc: last write wins, parents first. */
export function applyRemote(db: Db, res: Pick<SyncResponse, 'rows' | 'deletes'>): ApplyResult {
  const orphans: SyncRow[] = [];
  db.transaction((tx) => {
    const tombs = new Map<string, number>();
    for (const t of tx.select().from(syncTombstones).all()) tombs.set(tombKey(t.tbl, t.id), t.deletedAt);

    const exists = (tbl: IdTable, id: string) => {
      const t = ID_TABLES[tbl];
      return tx.select({ id: t.id }).from(t).where(eq(t.id, id)).get() !== undefined;
    };

    for (const tbl of SYNC_TABLES) {
      for (const row of res.rows) {
        if (row.tbl !== tbl) continue;
        const tomb = tombs.get(tombKey(tbl, row.id));
        if (tomb !== undefined && tomb > row.updatedAt) continue;

        if (tbl === 'settings') {
          if (!isSyncSettingKey(row.id) || typeof row.data.value !== 'string') continue;
          const local = tx.select().from(settings).where(eq(settings.key, row.id)).get();
          if (local && local.updatedAt > row.updatedAt) continue;
          const value = row.data.value;
          tx.insert(settings)
            .values({ key: row.id, value, updatedAt: row.updatedAt })
            .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: row.updatedAt } })
            .run();
          continue;
        }

        const table = ID_TABLES[tbl];
        const local = tx.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, row.id)).get();
        if (local && local.updatedAt > row.updatedAt) continue;

        const data: Record<string, unknown> = { ...row.data, id: row.id, updatedAt: row.updatedAt };
        let orphan = false;
        for (const [col, parent, nullable] of PARENTS[tbl] ?? []) {
          const ref = data[col];
          if (ref === null || ref === undefined) {
            if (!nullable) orphan = true;
          } else if (!exists(parent, String(ref))) {
            // A nullable link (workout -> routine) is dropped instead: the workout itself must not be lost.
            if (nullable) data[col] = null;
            else orphan = true;
          }
        }
        if (orphan) {
          orphans.push(row);
          continue;
        }
        const { id: _id, ...rest } = data;
        // Not "insert or replace": replacing a parent would cascade-delete its children.
        tx.insert(table)
          .values(data as never)
          .onConflictDoUpdate({ target: table.id, set: rest as never })
          .run();
      }
    }

    // Deleting rows here fires the delete triggers. Those tombstones describe the server's decision,
    // not a local one, so they are removed again below and never pushed back.
    const before = new Set(tombs.keys());
    for (const tbl of [...SYNC_TABLES].reverse()) {
      for (const del of res.deletes) {
        if (del.tbl !== tbl) continue;
        try {
          if (tbl === 'settings') {
            if (!isSyncSettingKey(del.id)) continue;
            const local = tx.select().from(settings).where(eq(settings.key, del.id)).get();
            if (local && local.updatedAt <= del.deletedAt) tx.delete(settings).where(eq(settings.key, del.id)).run();
            continue;
          }
          const table = ID_TABLES[tbl];
          const local = tx.select({ updatedAt: table.updatedAt }).from(table).where(eq(table.id, del.id)).get();
          if (local && local.updatedAt <= del.deletedAt) tx.delete(table).where(eq(table.id, del.id)).run();
        } catch {
          // A foreign key still points at this row (for example a newer local child). Keep the row.
        }
      }
    }
    for (const t of tx.select().from(syncTombstones).all()) {
      if (!before.has(tombKey(t.tbl, t.id))) {
        tx.delete(syncTombstones).where(and(eq(syncTombstones.tbl, t.tbl), eq(syncTombstones.id, t.id))).run();
      }
    }
  });
  return { orphans };
}

export type SyncTransport = (req: SyncRequest) => Promise<SyncResponse>;

/** One full sync: push local changes in batches, apply every response, then save the state. Throws on transport errors. */
export async function runSync(db: Db, transport: SyncTransport, now: () => number = Date.now): Promise<void> {
  const state = getSyncState(db);
  const startedAt = now();
  const { rows, deletes } = collectChanges(db, state.pushedAt);
  let since = state.since;
  let ri = 0;
  let di = 0;
  let pending: SyncRow[] = [];

  for (;;) {
    const batchRows = rows.slice(ri, ri + MAX_PUSH);
    ri += batchRows.length;
    const batchDeletes = deletes.slice(di, di + (MAX_PUSH - batchRows.length));
    di += batchDeletes.length;

    const res = await transport({ since, rows: batchRows, deletes: batchDeletes });
    // Rows whose parent had not arrived yet get another chance once later pages bring it.
    const result = applyRemote(db, { rows: [...pending, ...res.rows], deletes: res.deletes });
    pending = result.orphans;
    since = res.rev;

    if (ri >= rows.length && di >= deletes.length && !res.more) break;
  }
  saveSyncState(db, { ...getSyncState(db), since, pushedAt: startedAt });
}
