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

const BACKUP_TABLES = [
  { key: 'exercises', table: exercises },
  { key: 'routines', table: routines },
  { key: 'routineExercises', table: routineExercises },
  { key: 'routineSets', table: routineSets },
  { key: 'workouts', table: workouts },
  { key: 'workoutExercises', table: workoutExercises },
  { key: 'workoutSets', table: workoutSets },
] as const;

type BackupTable = Parameters<Db['insert']>[0];

function insertAll(tx: Db, table: BackupTable, rows: Row[], now: number): void {
  // A restore is deliberate and must win over the server's copy, so every row is stamped as just edited.
  for (const row of rows) {
    tx.insert(table).values({ ...row, updatedAt: now } as never).run();
  }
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
    for (const { table } of [...BACKUP_TABLES].reverse()) {
      tx.delete(table as Parameters<Db['delete']>[0]).run();
    }
    tx.delete(settings).where(inArray(settings.key, USER_SETTING_KEYS)).run();

    for (const [key, value] of Object.entries(data.settings)) {
      tx.insert(settings).values({ key, value: JSON.stringify(value), updatedAt: now }).run();
    }
    for (const { key, table } of BACKUP_TABLES) {
      insertAll(tx, table, data[key], now);
    }
    // Push everything again.
    resetPushed(tx);
  });
}
