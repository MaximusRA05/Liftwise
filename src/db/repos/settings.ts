import { eq, inArray } from 'drizzle-orm';
import type { Unit } from '../../domain/types';
import type { Db } from '../client';
import { settings } from '../schema';

export interface Settings {
  unit: Unit;
  defaultRestSec: number;
  plateStepKg: number;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  defaultRestSec: 120,
  plateStepKg: 0.5,
  haptics: true,
};

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

function parseStored(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function getSettings(db: Db): Settings {
  const rows = db.select().from(settings).where(inArray(settings.key, KEYS)).all();
  const merged: Settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const key = row.key as keyof Settings;
    const value = parseStored(row.value);
    // A corrupt value falls back to the default for that key rather than throwing.
    if (value !== undefined) (merged as Record<keyof Settings, unknown>)[key] = value;
  }
  return merged;
}

export function updateSettings(db: Db, patch: Partial<Settings>): Settings {
  db.transaction((tx) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      const json = JSON.stringify(value);
      const updatedAt = Date.now();
      tx.insert(settings)
        .values({ key, value: json, updatedAt })
        .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt } })
        .run();
    }
  });
  return getSettings(db);
}

/** The running rest timer. Stored as a settings row, but not a user setting: getSettings never reads it. */
export interface ActiveRest {
  endsAt: number;
  totalSec: number;
  nextLabel: string | null;
  notificationId: string | null;
}

const ACTIVE_REST_KEY = 'activeRest';

export function getActiveRest(db: Db): ActiveRest | null {
  const row = db.select().from(settings).where(eq(settings.key, ACTIVE_REST_KEY)).get();
  if (!row) return null;
  const value = parseStored(row.value) as Partial<ActiveRest> | undefined;
  if (!value || typeof value.endsAt !== 'number' || typeof value.totalSec !== 'number') return null;
  return {
    endsAt: value.endsAt,
    totalSec: value.totalSec,
    nextLabel: typeof value.nextLabel === 'string' ? value.nextLabel : null,
    notificationId: typeof value.notificationId === 'string' ? value.notificationId : null,
  };
}

/** Passing null removes the row. */
export function setActiveRest(db: Db, rest: ActiveRest | null, now: number): void {
  if (rest === null) {
    db.delete(settings).where(eq(settings.key, ACTIVE_REST_KEY)).run();
    return;
  }
  const json = JSON.stringify(rest);
  db.insert(settings)
    .values({ key: ACTIVE_REST_KEY, value: json, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: now } })
    .run();
}
