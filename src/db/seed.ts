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

/** Inserts seed exercises whose ids are not yet present. Safe to call on every launch. */
export function seedExercises(db: Db): void {
  const existing = new Set(db.select({ id: exercises.id }).from(exercises).all().map((r) => r.id));
  const missing = SEED.filter((e) => !existing.has(e.id));
  if (missing.length === 0) return;

  const now = Date.now();
  db.transaction((tx) => {
    tx.insert(exercises)
      .values(
        missing.map((e) => ({
          ...e,
          isCustom: false,
          restSec: null,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .onConflictDoNothing()
      .run();
  });
}
