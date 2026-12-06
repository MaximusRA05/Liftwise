// Seed data comes from exercises-dataset (https://github.com/hasaneyldrm/exercises-dataset), MIT licence,
// Copyright (c) 2026 Hasan Emir Yıldırım. Media is never stored here (see src/exercises/catalog.ts).
// Regenerate the JSON with: node --experimental-strip-types scripts/import-exercises.mjs [path to exercises.json]
import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm';
import type { ExerciseType } from '../domain/types';
import type { Db } from './client';
import { exercises, routineExercises, workoutExercises } from './schema';
import seedJson from './seed/exercises.json';
import legacyJson from './seed/legacyIds.json';

interface SeedExercise {
  id: string;
  name: string;
  type: ExerciseType;
  equipment: string;
  muscle: string;
}

const SEED = seedJson as SeedExercise[];
/** Ids of the 230 exercises of the first seed (free-exercise-db). Frozen: new ids never join this list. */
const LEGACY_IDS = legacyJson as string[];
// SQLite caps bound parameters per statement; 50 rows x 9 columns stays well under the limit.
const CHUNK = 50;

/** Inserts seed exercises whose ids are not yet present and hides unused legacy ones. Safe to call on every launch. */
export function seedExercises(db: Db): void {
  insertMissing(db);
  hideUnusedLegacy(db);
}

function insertMissing(db: Db): void {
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

/**
 * Soft-deletes legacy seed exercises that nothing references, so the picker only shows the new library.
 * Kept untouched: custom exercises, anything a workout or routine uses (history and PRs stay intact),
 * and rows that were ever edited (updatedAt > 0). updatedAt stays 0, so a push (updatedAt >= 1) never
 * carries the hide, and a pulled copy that brings the row back is simply hidden again on the next launch.
 * Idempotent. Returns how many rows were hidden.
 */
export function hideUnusedLegacy(db: Db): number {
  const usedInRoutines = db.select({ id: routineExercises.exerciseId }).from(routineExercises);
  const usedInWorkouts = db.select({ id: workoutExercises.exerciseId }).from(workoutExercises);
  const hidden = db
    .update(exercises)
    .set({ deletedAt: Date.now() })
    .where(
      and(
        inArray(exercises.id, LEGACY_IDS),
        eq(exercises.isCustom, false),
        eq(exercises.updatedAt, 0),
        isNull(exercises.deletedAt),
        notInArray(exercises.id, usedInRoutines),
        notInArray(exercises.id, usedInWorkouts),
      ),
    )
    .returning({ id: exercises.id })
    .all();
  return hidden.length;
}
