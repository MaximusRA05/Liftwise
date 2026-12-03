import { inArray } from 'drizzle-orm';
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
