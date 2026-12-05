// Sync wire protocol. This file is duplicated byte for byte at src/sync/protocol.ts in the app;
// a jest test in the app fails if the two copies drift. Edit both together.

/** App tables that sync. Order matters: parents come before children. */
export const SYNC_TABLES = [
  'exercises',
  'routines',
  'routineExercises',
  'routineSets',
  'workouts',
  'workoutExercises',
  'workoutSets',
  'settings',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

/** Settings keys that are user preferences and sync. Every other settings key stays on the device. */
export const SYNC_SETTING_KEYS = ['unit', 'defaultRestSec', 'plateStepKg', 'haptics'] as const;

/** Most entries (rows plus tombstones) in one request, and most returned in one response page. */
export const MAX_PUSH = 500;
export const MAX_PULL = 1000;
export const MAX_ID_LENGTH = 64;

export interface SyncRow {
  tbl: SyncTable;
  id: string;
  updatedAt: number;
  data: Record<string, unknown>;
}

export interface SyncTombstone {
  tbl: SyncTable;
  id: string;
  deletedAt: number;
}

export interface SyncRequest {
  /** The last rev this device has applied; 0 pulls everything. */
  since: number;
  rows: SyncRow[];
  deletes: SyncTombstone[];
}

export interface SyncResponse {
  /** The cursor to send as `since` next time. */
  rev: number;
  /** True when more changes are waiting; ask again with since = rev. */
  more: boolean;
  rows: SyncRow[];
  deletes: SyncTombstone[];
}
