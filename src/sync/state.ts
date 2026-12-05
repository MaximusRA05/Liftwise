import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { settings } from '../db/schema';

/** Sync bookkeeping, kept in the settings table under the key `sync`. getSettings never reads it. */
export interface SyncState {
  userId: string | null;
  /** The last server rev this phone has applied. */
  since: number;
  /** Local changes older than this are already on the server. */
  pushedAt: number;
}

export const SYNC_STATE_KEY = 'sync';
const EMPTY: SyncState = { userId: null, since: 0, pushedAt: 0 };

export function getSyncState(db: Db): SyncState {
  const row = db.select().from(settings).where(eq(settings.key, SYNC_STATE_KEY)).get();
  if (!row) return { ...EMPTY };
  try {
    const v = JSON.parse(row.value) as Partial<SyncState>;
    return {
      userId: typeof v.userId === 'string' ? v.userId : null,
      since: typeof v.since === 'number' ? v.since : 0,
      pushedAt: typeof v.pushedAt === 'number' ? v.pushedAt : 0,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveSyncState(db: Db, state: SyncState, now = Date.now()): void {
  const json = JSON.stringify(state);
  db.insert(settings)
    .values({ key: SYNC_STATE_KEY, value: json, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: now } })
    .run();
}

/** After signing in: a different account than last time means pull everything and push everything. */
export function adoptUser(db: Db, userId: string): void {
  const s = getSyncState(db);
  if (s.userId === userId) return;
  saveSyncState(db, { userId, since: 0, pushedAt: 0 });
}

/** After a restore: push every restored row again. */
export function resetPushed(db: Db): void {
  const s = getSyncState(db);
  saveSyncState(db, { ...s, pushedAt: 0 });
}

/** Device-only flag (never synced): the first-launch sign-in screen has been shown. */
export const SIGN_IN_OFFERED_KEY = 'signInOffered';

export function getSignInOffered(db: Db): boolean {
  return db.select().from(settings).where(eq(settings.key, SIGN_IN_OFFERED_KEY)).get()?.value === 'true';
}

export function setSignInOffered(db: Db, now = Date.now()): void {
  db.insert(settings)
    .values({ key: SIGN_IN_OFFERED_KEY, value: 'true', updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value: 'true', updatedAt: now } })
    .run();
}
