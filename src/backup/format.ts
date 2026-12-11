import type { Db } from '../db/client';
import { getSettings, DEFAULT_SETTINGS, type Settings } from '../db/repos/settings';
import {
  exercises,
  routineExercises,
  routineSets,
  routines,
  workoutExercises,
  workoutSets,
  workouts,
} from '../db/schema';
import { EXERCISE_TYPES, PR_KINDS, SET_TYPES } from '../domain/types';

export const BACKUP_VERSION = 1;

export type Row = Record<string, unknown> & { id: string };

export interface BackupV1 {
  app: 'liftwise';
  version: 1;
  exportedAt: number;
  settings: Settings;
  exercises: Row[];
  routines: Row[];
  routineExercises: Row[];
  routineSets: Row[];
  workouts: Row[];
  workoutExercises: Row[];
  workoutSets: Row[];
}

/** Keys of the table rows in a backup, in insertion order (parents before children). */
export const TABLE_KEYS = [
  'exercises',
  'routines',
  'routineExercises',
  'routineSets',
  'workouts',
  'workoutExercises',
  'workoutSets',
] as const;

export type ParseResult = { ok: true; data: BackupV1 } | { ok: false; error: string };

/**
 * Raw rows of every table, including soft-deleted ones. The unfinished workout and its rows are left out,
 * because a backup is taken between sessions. Settings are the user settings only (no internal keys).
 */
export function buildBackup(db: Db, now: number): BackupV1 {
  const workoutRows = db
    .select()
    .from(workouts)
    .all()
    .filter((workout) => workout.finishedAt !== null);
  const finishedWorkoutIds = new Set(workoutRows.map((workout) => workout.id));
  const workoutExerciseRows = db
    .select()
    .from(workoutExercises)
    .all()
    .filter((workoutExercise) => finishedWorkoutIds.has(workoutExercise.workoutId));
  const workoutExerciseIds = new Set(workoutExerciseRows.map((workoutExercise) => workoutExercise.id));
  const workoutSetRows = db
    .select()
    .from(workoutSets)
    .all()
    .filter((workoutSet) => workoutExerciseIds.has(workoutSet.workoutExerciseId));

  return {
    app: 'liftwise',
    version: BACKUP_VERSION,
    exportedAt: now,
    settings: getSettings(db),
    exercises: db.select().from(exercises).all(),
    routines: db.select().from(routines).all(),
    routineExercises: db.select().from(routineExercises).all(),
    routineSets: db.select().from(routineSets).all(),
    workouts: workoutRows,
    workoutExercises: workoutExerciseRows,
    workoutSets: workoutSetRows,
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

type FieldKind =
  | 'text'
  | 'nullableText'
  | 'number'
  | 'nullableNumber'
  | 'boolean'
  /** A string that must be one of the listed values. */
  | { enum: readonly string[] }
  /** An array whose every entry must be one of the listed values. */
  | { enumArray: readonly string[] };
type TableKey = (typeof TABLE_KEYS)[number];
type TableMap = Record<TableKey, Row[]>;

/** Column kinds per table, from src/db/schema.ts. Every column is listed. */
const ROW_SHAPES: Record<TableKey, Record<string, FieldKind>> = {
  exercises: {
    name: 'text',
    type: { enum: EXERCISE_TYPES },
    equipment: 'text',
    muscle: 'text',
    isCustom: 'boolean',
    restSec: 'nullableNumber',
    createdAt: 'number',
    updatedAt: 'number',
    deletedAt: 'nullableNumber',
  },
  routines: {
    name: 'text',
    position: 'number',
    createdAt: 'number',
    updatedAt: 'number',
    deletedAt: 'nullableNumber',
  },
  routineExercises: {
    routineId: 'text',
    exerciseId: 'text',
    position: 'number',
    supersetGroup: 'nullableText',
    restSec: 'nullableNumber',
    createdAt: 'number',
    updatedAt: 'number',
  },
  routineSets: {
    routineExerciseId: 'text',
    position: 'number',
    setType: { enum: SET_TYPES },
    kg: 'nullableNumber',
    reps: 'nullableNumber',
    durationSec: 'nullableNumber',
    distanceM: 'nullableNumber',
    createdAt: 'number',
    updatedAt: 'number',
  },
  workouts: {
    routineId: 'nullableText',
    name: 'text',
    startedAt: 'number',
    finishedAt: 'number',
    note: 'text',
    createdAt: 'number',
    updatedAt: 'number',
  },
  workoutExercises: {
    workoutId: 'text',
    exerciseId: 'text',
    position: 'number',
    supersetGroup: 'nullableText',
    restSec: 'nullableNumber',
    createdAt: 'number',
    updatedAt: 'number',
  },
  workoutSets: {
    workoutExerciseId: 'text',
    position: 'number',
    setType: { enum: SET_TYPES },
    kg: 'nullableNumber',
    reps: 'nullableNumber',
    rpe: 'nullableNumber',
    durationSec: 'nullableNumber',
    distanceM: 'nullableNumber',
    completed: 'boolean',
    completedAt: 'nullableNumber',
    prs: { enumArray: PR_KINDS },
    createdAt: 'number',
    updatedAt: 'number',
  },
};

function isValidFieldValue(kind: FieldKind, value: unknown): boolean {
  if (typeof kind === 'object') {
    if ('enum' in kind) {
      return typeof value === 'string' && kind.enum.includes(value);
    }
    return Array.isArray(value) && value.every((item) => typeof item === 'string' && kind.enumArray.includes(item));
  }
  switch (kind) {
    case 'text':
      return typeof value === 'string';
    case 'nullableText':
      return value === null || typeof value === 'string';
    case 'number':
      return isFiniteNumber(value);
    case 'nullableNumber':
      return value === null || isFiniteNumber(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

/** First problem with a row, or null. A backup holds finished workouts only: buildBackup never writes an unfinished one. */
function validateRow(tableKey: TableKey, row: Row): string | null {
  if (tableKey === 'workouts' && row.finishedAt === null) {
    return 'Backup contains an unfinished workout.';
  }
  for (const [field, kind] of Object.entries(ROW_SHAPES[tableKey])) {
    if (!isValidFieldValue(kind, row[field])) {
      return `Backup ${tableKey} row ${row.id} has an invalid ${field}.`;
    }
  }
  return null;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** Accepts only the user setting keys. Missing keys take the default; present keys must have the right type. */
function parseSettings(value: unknown): { ok: true; settings: Settings } | { ok: false; error: string } {
  if (!isObject(value)) return fail('Backup settings are missing.');
  const parsed: Settings = { ...DEFAULT_SETTINGS };
  if (value.unit !== undefined) {
    if (value.unit !== 'kg' && value.unit !== 'lb') return fail('Backup has an invalid unit.');
    parsed.unit = value.unit;
  }
  if (value.defaultRestSec !== undefined) {
    if (!isFiniteNumber(value.defaultRestSec) || value.defaultRestSec <= 0) {
      return fail('Backup has an invalid rest time.');
    }
    parsed.defaultRestSec = value.defaultRestSec;
  }
  if (value.plateStepKg !== undefined) {
    if (!isFiniteNumber(value.plateStepKg) || value.plateStepKg <= 0) {
      return fail('Backup has an invalid plate step.');
    }
    parsed.plateStepKg = value.plateStepKg;
  }
  if (value.haptics !== undefined) {
    if (typeof value.haptics !== 'boolean') return fail('Backup has an invalid haptics setting.');
    parsed.haptics = value.haptics;
  }
  return { ok: true, settings: parsed };
}

function collectIds(rows: Row[]): Set<string> {
  return new Set(rows.map((row) => row.id));
}

function parseTables(raw: Record<string, unknown>): { ok: true; tables: TableMap } | { ok: false; error: string } {
  const tables = {} as TableMap;
  for (const tableKey of TABLE_KEYS) {
    const rawRows = raw[tableKey];
    if (!Array.isArray(rawRows)) return fail(`Backup is missing ${tableKey}.`);

    for (const rawRow of rawRows) {
      if (!isObject(rawRow) || typeof rawRow.id !== 'string') {
        return fail(`Backup ${tableKey} has a row without an id.`);
      }
      const error = validateRow(tableKey, rawRow as Row);
      if (error) return fail(error);
    }

    const rows = rawRows as Row[];
    if (collectIds(rows).size !== rows.length) {
      return fail(`Backup ${tableKey} has duplicate ids.`);
    }
    tables[tableKey] = rows;
  }
  return { ok: true, tables };
}

interface ForeignKeyCheck {
  table: TableKey;
  field: string;
  targetTable: 'exercises' | 'routines' | 'routineExercises' | 'workouts' | 'workoutExercises';
  nullable?: boolean;
}

const FOREIGN_KEY_CHECKS: readonly ForeignKeyCheck[] = [
  { table: 'routineExercises', field: 'routineId', targetTable: 'routines' },
  { table: 'routineExercises', field: 'exerciseId', targetTable: 'exercises' },
  { table: 'routineSets', field: 'routineExerciseId', targetTable: 'routineExercises' },
  { table: 'workouts', field: 'routineId', targetTable: 'routines', nullable: true },
  { table: 'workoutExercises', field: 'workoutId', targetTable: 'workouts' },
  { table: 'workoutExercises', field: 'exerciseId', targetTable: 'exercises' },
  { table: 'workoutSets', field: 'workoutExerciseId', targetTable: 'workoutExercises' },
];

function findDanglingReference(
  rows: Row[],
  field: string,
  targetIds: Set<string>,
  tableName: TableKey,
  nullable = false,
): string | null {
  for (const row of rows) {
    const referenceId = row[field];
    if (nullable && (referenceId === null || referenceId === undefined)) continue;
    if (typeof referenceId !== 'string' || !targetIds.has(referenceId)) {
      return `Backup ${tableName} row ${row.id} points at a missing ${field}.`;
    }
  }
  return null;
}

function validateForeignKeys(tables: TableMap): string | null {
  const targetIdsByTable = {
    exercises: collectIds(tables.exercises),
    routines: collectIds(tables.routines),
    routineExercises: collectIds(tables.routineExercises),
    workouts: collectIds(tables.workouts),
    workoutExercises: collectIds(tables.workoutExercises),
  };

  for (const check of FOREIGN_KEY_CHECKS) {
    const error = findDanglingReference(
      tables[check.table],
      check.field,
      targetIdsByTable[check.targetTable],
      check.table,
      check.nullable,
    );
    if (error) return error;
  }
  return null;
}

/**
 * Validates a backup file's text. Nothing is written here: the caller restores only when ok is true.
 * Checks the app tag, the version, the shape of each table, id uniqueness and foreign key integrity.
 */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('This file is not valid JSON.');
  }
  if (!isObject(raw) || raw.app !== 'liftwise') {
    return fail('This is not a Liftwise backup file.');
  }
  if (raw.version !== BACKUP_VERSION) {
    return fail(`Unsupported backup version ${String(raw.version)}. This app reads version ${BACKUP_VERSION}.`);
  }
  if (!isFiniteNumber(raw.exportedAt)) {
    return fail('Backup is missing exportedAt.');
  }

  const settingsResult = parseSettings(raw.settings);
  if (!settingsResult.ok) return settingsResult;

  const tablesResult = parseTables(raw);
  if (!tablesResult.ok) return tablesResult;

  const foreignKeyError = validateForeignKeys(tablesResult.tables);
  if (foreignKeyError) return fail(foreignKeyError);

  return {
    ok: true,
    data: {
      app: 'liftwise',
      version: BACKUP_VERSION,
      exportedAt: raw.exportedAt,
      settings: settingsResult.settings,
      ...tablesResult.tables,
    },
  };
}

/** Setting keys a backup carries. Internal keys (such as activeRest) are never part of a backup. */
export const USER_SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);
