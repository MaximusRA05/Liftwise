// Seed data comes from free-exercise-db (https://github.com/yuhonas/free-exercise-db), released under the Unlicense (public domain).
// Regenerate the JSON with: node scripts/import-exercises.mjs <path to exercises.json>
import type { ExerciseType } from '../domain/types';
import type { Db } from './client';
import { exercises } from './schema';
import seedJson from './seed/exercises.json';

interface SeedExercise {
  id: string;
  name: string;
  type: ExerciseType;
  equipment: string;
  muscle: string;
}

const SEED = seedJson as SeedExercise[];
// SQLite caps bound parameters per statement; 50 rows x 9 columns stays well under the limit.
const CHUNK = 50;

/** Inserts seed exercises whose ids are not yet present, in one transaction. Safe to call on every launch. */
export function seedExercises(db: Db): void {
  const existing = new Set(db.select({ id: exercises.id }).from(exercises).all().map((r) => r.id));
  const missing = SEED.filter((e) => !existing.has(e.id));
  if (missing.length === 0) return;

  // Stamped 0 so a new phone's seed never beats a real edit and is never pushed (collectChanges asks for >= 1).
  const rows = missing.map((e) => ({ ...e, isCustom: false, restSec: null, createdAt: 0, updatedAt: 0 }));
  db.transaction((tx) => {
    for (let i = 0; i < rows.length; i += CHUNK) {
      tx.insert(exercises).values(rows.slice(i, i + CHUNK)).onConflictDoNothing().run();
    }
  });
}
