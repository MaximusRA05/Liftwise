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
  const workoutRows = db.select().from(workouts).all().filter((w) => w.finishedAt !== null);
  const finishedIds = new Set(workoutRows.map((w) => w.id));
  const workoutExerciseRows = db
    .select()
    .from(workoutExercises)
    .all()
    .filter((r) => finishedIds.has(r.workoutId));
  const workoutExerciseIds = new Set(workoutExerciseRows.map((r) => r.id));
  const workoutSetRows = db
    .select()
    .from(workoutSets)
    .all()
    .filter((r) => workoutExerciseIds.has(r.workoutExerciseId));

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

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

type FieldKind =
  | 'text'
  | 'textN'
  | 'num'
  | 'numN'
  | 'bool'
  /** A string that must be one of the listed values. */
  | { enum: readonly string[] }
  /** An array whose every entry must be one of the listed values. */
  | { enumArr: readonly string[] };
type TableKey = (typeof TABLE_KEYS)[number];

/** Column kinds per table, from src/db/schema.ts. Every column is listed. */
const ROW_SHAPES: Record<TableKey, Record<string, FieldKind>> = {
  exercises: { name: 'text', type: { enum: EXERCISE_TYPES }, equipment: 'text', muscle: 'text', isCustom: 'bool', restSec: 'numN', createdAt: 'num', updatedAt: 'num', deletedAt: 'numN' },
  routines: { name: 'text', position: 'num', createdAt: 'num', updatedAt: 'num', deletedAt: 'numN' },
  routineExercises: { routineId: 'text', exerciseId: 'text', position: 'num', supersetGroup: 'textN', restSec: 'numN', createdAt: 'num', updatedAt: 'num' },
  routineSets: { routineExerciseId: 'text', position: 'num', setType: { enum: SET_TYPES }, kg: 'numN', reps: 'numN', durationSec: 'numN', distanceM: 'numN', createdAt: 'num', updatedAt: 'num' },
  workouts: { routineId: 'textN', name: 'text', startedAt: 'num', finishedAt: 'num', note: 'text', createdAt: 'num', updatedAt: 'num' },
  workoutExercises: { workoutId: 'text', exerciseId: 'text', position: 'num', supersetGroup: 'textN', restSec: 'numN', createdAt: 'num', updatedAt: 'num' },
  workoutSets: { workoutExerciseId: 'text', position: 'num', setType: { enum: SET_TYPES }, kg: 'numN', reps: 'numN', rpe: 'numN', durationSec: 'numN', distanceM: 'numN', completed: 'bool', completedAt: 'numN', prs: { enumArr: PR_KINDS }, createdAt: 'num', updatedAt: 'num' },
};

function kindOk(kind: FieldKind, v: unknown): boolean {
  if (typeof kind === 'object') {
    if ('enum' in kind) return typeof v === 'string' && kind.enum.includes(v);
    return Array.isArray(v) && v.every((item) => typeof item === 'string' && kind.enumArr.includes(item));
  }
  switch (kind) {
    case 'text':
      return typeof v === 'string';
    case 'textN':
      return v === null || typeof v === 'string';
    case 'num':
      return isFiniteNum(v);
    case 'numN':
      return v === null || isFiniteNum(v);
    case 'bool':
      return typeof v === 'boolean';
  }
}

/** First problem with a row, or null. A backup holds finished workouts only: buildBackup never writes an unfinished one. */
function checkRow(key: TableKey, row: Row): string | null {
  if (key === 'workouts' && row.finishedAt === null) return 'Backup contains an unfinished workout.';
  for (const [field, kind] of Object.entries(ROW_SHAPES[key])) {
    if (!kindOk(kind, row[field])) return `Backup ${key} row ${row.id} has an invalid ${field}.`;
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
function parseSettings(value: unknown): Settings | string {
  if (!isObject(value)) return 'Backup settings are missing.';
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (value.unit !== undefined) {
    if (value.unit !== 'kg' && value.unit !== 'lb') return 'Backup has an invalid unit.';
    out.unit = value.unit;
  }
  if (value.defaultRestSec !== undefined) {
    if (!isFiniteNum(value.defaultRestSec) || value.defaultRestSec <= 0) return 'Backup has an invalid rest time.';
    out.defaultRestSec = value.defaultRestSec;
  }
  if (value.plateStepKg !== undefined) {
    if (!isFiniteNum(value.plateStepKg) || value.plateStepKg <= 0) return 'Backup has an invalid plate step.';
    out.plateStepKg = value.plateStepKg;
  }
  if (value.haptics !== undefined) {
    if (typeof value.haptics !== 'boolean') return 'Backup has an invalid haptics setting.';
    out.haptics = value.haptics;
  }
  return out;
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
  if (!isObject(raw) || raw.app !== 'liftwise') return fail('This is not a Liftwise backup file.');
  if (raw.version !== BACKUP_VERSION) {
    return fail(`Unsupported backup version ${String(raw.version)}. This app reads version ${BACKUP_VERSION}.`);
  }
  if (!isFiniteNum(raw.exportedAt)) return fail('Backup is missing exportedAt.');

  const settingsOrError = parseSettings(raw.settings);
  if (typeof settingsOrError === 'string') return fail(settingsOrError);

  const tables: Record<string, Row[]> = {};
  for (const key of TABLE_KEYS) {
    const rows = raw[key];
    if (!Array.isArray(rows)) return fail(`Backup is missing ${key}.`);
    for (const row of rows) {
      if (!isObject(row) || typeof row.id !== 'string') return fail(`Backup ${key} has a row without an id.`);
      const problem = checkRow(key, row as Row);
      if (problem) return fail(problem);
    }
    const ids = new Set((rows as Row[]).map((r) => r.id));
    if (ids.size !== rows.length) return fail(`Backup ${key} has duplicate ids.`);
    tables[key] = rows as Row[];
  }

  const ref = (rows: Row[]) => new Set(rows.map((r) => r.id));
  const exerciseIds = ref(tables.exercises);
  const routineIds = ref(tables.routines);
  const routineExerciseIds = ref(tables.routineExercises);
  const workoutIds = ref(tables.workouts);
  const workoutExerciseIds = ref(tables.workoutExercises);

  const dangling = (rows: Row[], field: string, target: Set<string>, name: string, nullable = false): string | null => {
    for (const row of rows) {
      const v = row[field];
      if (nullable && (v === null || v === undefined)) continue;
      if (typeof v !== 'string' || !target.has(v)) return `Backup ${name} row ${row.id} points at a missing ${field}.`;
    }
    return null;
  };

  const problems = [
    dangling(tables.routineExercises, 'routineId', routineIds, 'routineExercises'),
    dangling(tables.routineExercises, 'exerciseId', exerciseIds, 'routineExercises'),
    dangling(tables.routineSets, 'routineExerciseId', routineExerciseIds, 'routineSets'),
    dangling(tables.workouts, 'routineId', routineIds, 'workouts', true),
    dangling(tables.workoutExercises, 'workoutId', workoutIds, 'workoutExercises'),
    dangling(tables.workoutExercises, 'exerciseId', exerciseIds, 'workoutExercises'),
    dangling(tables.workoutSets, 'workoutExerciseId', workoutExerciseIds, 'workoutSets'),
  ];
  const problem = problems.find((p) => p !== null);
  if (problem) return fail(problem);

  return {
    ok: true,
    data: {
      app: 'liftwise',
      version: BACKUP_VERSION,
      exportedAt: raw.exportedAt,
      settings: settingsOrError,
      exercises: tables.exercises,
      routines: tables.routines,
      routineExercises: tables.routineExercises,
      routineSets: tables.routineSets,
      workouts: tables.workouts,
      workoutExercises: tables.workoutExercises,
      workoutSets: tables.workoutSets,
    },
  };
}

/** Setting keys a backup carries. Internal keys (such as activeRest) are never part of a backup. */
export const USER_SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);
