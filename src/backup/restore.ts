import { inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { getActiveWorkout } from '../db/repos/workouts';
import {
  exercises,
  routineExercises,
  routineSets,
  routines,
  settings,
  workoutExercises,
  workoutSets,
  workouts,
} from '../db/schema';
import { resetPushed } from '../sync/state';
import { USER_SETTING_KEYS, type BackupV1, type Row } from './format';

export const ACTIVE_WORKOUT_RESTORE_MESSAGE =
  'Finish or discard the workout in progress before restoring a backup.';

function insertAll(tx: Db, table: Parameters<Db['insert']>[0], rows: Row[], now: number): void {
  // A restore is deliberate and must win over the server's copy, so every row is stamped as just edited.
  for (const row of rows) tx.insert(table).values({ ...row, updatedAt: now } as never).run();
}

/**
 * Replaces all data with the backup, in one transaction. Refused while a workout is active.
 * Internal settings keys (such as the running rest timer) are left alone.
 * Call parseBackup first: this function trusts the shape of `data`.
 */
export function restoreBackup(db: Db, data: BackupV1): void {
  if (getActiveWorkout(db)) throw new Error(ACTIVE_WORKOUT_RESTORE_MESSAGE);
  const now = Date.now();

  db.transaction((tx) => {
    // Children first, so no foreign key is ever left dangling.
    tx.delete(workoutSets).run();
    tx.delete(workoutExercises).run();
    tx.delete(workouts).run();
    tx.delete(routineSets).run();
    tx.delete(routineExercises).run();
    tx.delete(routines).run();
    tx.delete(exercises).run();
    tx.delete(settings).where(inArray(settings.key, USER_SETTING_KEYS)).run();

    for (const [key, value] of Object.entries(data.settings)) {
      const json = JSON.stringify(value);
      tx.insert(settings).values({ key, value: json, updatedAt: now }).run();
    }
    insertAll(tx, exercises, data.exercises, now);
    insertAll(tx, routines, data.routines, now);
    insertAll(tx, routineExercises, data.routineExercises, now);
    insertAll(tx, routineSets, data.routineSets, now);
    insertAll(tx, workouts, data.workouts, now);
    insertAll(tx, workoutExercises, data.workoutExercises, now);
    insertAll(tx, workoutSets, data.workoutSets, now);
    // Push everything again.
    resetPushed(tx);
  });
}
