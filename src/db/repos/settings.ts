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

export function getSettings(db: Db): Settings {
  const rows = db.select().from(settings).where(inArray(settings.key, KEYS)).all();
  const stored = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)])) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...stored };
}

export function updateSettings(db: Db, patch: Partial<Settings>): Settings {
  db.transaction((tx) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      const json = JSON.stringify(value);
      tx.insert(settings)
        .values({ key, value: json })
        .onConflictDoUpdate({ target: settings.key, set: { value: json } })
        .run();
    }
  });
  return getSettings(db);
}
