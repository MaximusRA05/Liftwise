import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { AppDb } from '../db/client.js';
import { syncRows, syncUsers } from '../db/schema.js';
import {
  MAX_ID_LENGTH,
  MAX_PULL,
  MAX_PUSH,
  SYNC_TABLES,
  type SyncRequest,
  type SyncResponse,
  type SyncRow,
  type SyncTable,
  type SyncTombstone,
} from './protocol.js';

export class BadRequest extends Error {}

const TABLES = new Set<string>(SYNC_TABLES);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isTime(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function checkKey(v: Record<string, unknown>, at: string): { tbl: SyncTable; id: string } {
  if (typeof v.tbl !== 'string' || !TABLES.has(v.tbl)) throw new BadRequest(`${at}: unknown table`);
  if (typeof v.id !== 'string' || v.id.length === 0 || v.id.length > MAX_ID_LENGTH) throw new BadRequest(`${at}: bad id`);
  return { tbl: v.tbl as SyncTable, id: v.id };
}

/** Validates an untrusted body. Throws BadRequest naming the first bad entry. */
export function parseSyncRequest(body: unknown): SyncRequest {
  if (!isRecord(body)) throw new BadRequest('body must be an object');
  const { since, rows, deletes } = body;
  if (!isTime(since)) throw new BadRequest('since must be a non-negative integer');
  if (!Array.isArray(rows) || !Array.isArray(deletes)) throw new BadRequest('rows and deletes must be arrays');
  if (rows.length + deletes.length > MAX_PUSH) throw new BadRequest(`at most ${MAX_PUSH} entries per request`);
  const outRows: SyncRow[] = rows.map((r, i) => {
    if (!isRecord(r)) throw new BadRequest(`rows[${i}]: not an object`);
    const key = checkKey(r, `rows[${i}]`);
    if (!isTime(r.updatedAt)) throw new BadRequest(`rows[${i}]: bad updatedAt`);
    if (!isRecord(r.data)) throw new BadRequest(`rows[${i}]: data must be an object`);
    return { ...key, updatedAt: r.updatedAt, data: r.data };
  });
  const outDeletes: SyncTombstone[] = deletes.map((d, i) => {
    if (!isRecord(d)) throw new BadRequest(`deletes[${i}]: not an object`);
    const key = checkKey(d, `deletes[${i}]`);
    if (!isTime(d.deletedAt)) throw new BadRequest(`deletes[${i}]: bad deletedAt`);
    return { ...key, deletedAt: d.deletedAt };
  });
  return { since, rows: outRows, deletes: outDeletes };
}

/** Keeps the newest entry per key: Postgres refuses to upsert one key twice in a statement. */
function newestPerKey<T extends { tbl: string; id: string }>(items: T[], time: (t: T) => number): T[] {
  const byKey = new Map<string, T>();
  for (const it of items) {
    const k = `${it.tbl}\u0000${it.id}`;
    const prev = byKey.get(k);
    if (!prev || time(it) >= time(prev)) byKey.set(k, it);
  }
  return [...byKey.values()];
}

/**
 * Applies a push and returns the next page of changes, in one transaction.
 * Last write wins per key: a row needs updatedAt >= the stored row's updatedAt and any stored
 * tombstone's deletedAt; a tombstone needs deletedAt >= the stored updatedAt.
 */
export async function runSync(db: AppDb, userId: string, req: SyncRequest): Promise<SyncResponse> {
  const rows = newestPerKey(req.rows, (r) => r.updatedAt);
  const deletes = newestPerKey(req.deletes, (d) => d.deletedAt);

  return db.transaction(async (tx) => {
    await tx.insert(syncUsers).values({ userId }).onConflictDoNothing();
    await tx.select().from(syncUsers).where(eq(syncUsers.userId, userId)).for('update');

    if (rows.length > 0) {
      await tx
        .insert(syncRows)
        .values(
          rows.map((r) => ({
            userId,
            tbl: r.tbl,
            id: r.id,
            updatedAt: r.updatedAt,
            deletedAt: null,
            data: r.data,
            rev: sql`nextval('sync_rev')`,
          })),
        )
        .onConflictDoUpdate({
          target: [syncRows.userId, syncRows.tbl, syncRows.id],
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`null`,
            data: sql`excluded.data`,
            rev: sql`nextval('sync_rev')`,
          },
          setWhere: sql`excluded.updated_at >= greatest(${syncRows.updatedAt}, coalesce(${syncRows.deletedAt}, 0))`,
        });
    }

    if (deletes.length > 0) {
      await tx
        .insert(syncRows)
        .values(
          deletes.map((d) => ({
            userId,
            tbl: d.tbl,
            id: d.id,
            updatedAt: d.deletedAt,
            deletedAt: d.deletedAt,
            data: null,
            rev: sql`nextval('sync_rev')`,
          })),
        )
        .onConflictDoUpdate({
          target: [syncRows.userId, syncRows.tbl, syncRows.id],
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            data: sql`null`,
            rev: sql`nextval('sync_rev')`,
          },
          setWhere: sql`excluded.deleted_at >= ${syncRows.updatedAt}`,
        });
    }

    const page = await tx
      .select()
      .from(syncRows)
      .where(and(eq(syncRows.userId, userId), gt(syncRows.rev, req.since)))
      .orderBy(asc(syncRows.rev))
      .limit(MAX_PULL + 1);

    const more = page.length > MAX_PULL;
    const entries = more ? page.slice(0, MAX_PULL) : page;
    const out: SyncResponse = { rev: req.since, more, rows: [], deletes: [] };
    for (const e of entries) {
      out.rev = e.rev;
      const tbl = e.tbl as SyncTable;
      if (e.deletedAt !== null) out.deletes.push({ tbl, id: e.id, deletedAt: e.deletedAt });
      else out.rows.push({ tbl, id: e.id, updatedAt: e.updatedAt, data: e.data ?? {} });
    }
    return out;
  });
}
