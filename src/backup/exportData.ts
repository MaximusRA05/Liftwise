import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Db } from '../db/client';
import type { Unit } from '../domain/types';
import { buildBackup } from './format';
import { workoutsCsv } from './csv';

/** Writes the text to the cache folder and opens the system share sheet with it. */
async function shareText(fileName: string, mimeType: string, content: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName });
}

function formatDateStamp(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

export async function exportBackupFile(db: Db, now: number): Promise<void> {
  const json = JSON.stringify(buildBackup(db, now), null, 2);
  await shareText(`liftwise-backup-${formatDateStamp(now)}.json`, 'application/json', json);
}

export async function exportCsvFile(db: Db, unit: Unit, now: number): Promise<void> {
  await shareText(`liftwise-workouts-${formatDateStamp(now)}.csv`, 'text/csv', workoutsCsv(db, unit));
}
