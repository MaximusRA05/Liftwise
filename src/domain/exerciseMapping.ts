// Maps a record of the exercises-dataset (https://github.com/hasaneyldrm/exercises-dataset, MIT) to the
// type, muscle and equipment vocabulary of this app. Pure; used by scripts/import-exercises.mjs.
import type { ExerciseType } from './types';

export interface DatasetRecord {
  name: string;
  category?: string;
  body_part?: string;
  equipment?: string;
  target?: string;
}

export interface MappedExercise {
  name: string;
  type: ExerciseType;
  muscle: string;
  equipment: string;
}

const TARGET_MUSCLE: Record<string, string> = {
  pectorals: 'chest',
  'serratus anterior': 'chest',
  lats: 'back',
  'upper back': 'back',
  spine: 'back',
  traps: 'back',
  'levator scapulae': 'back',
  delts: 'shoulders',
  biceps: 'biceps',
  forearms: 'biceps',
  triceps: 'triceps',
  quads: 'legs',
  hamstrings: 'legs',
  calves: 'legs',
  adductors: 'legs',
  abductors: 'legs',
  glutes: 'glutes',
  abs: 'core',
  'cardiovascular system': 'cardio',
};

const BODY_PART_MUSCLE: Record<string, string> = {
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulders',
  neck: 'shoulders',
  waist: 'core',
  'upper legs': 'legs',
  'lower legs': 'legs',
  'upper arms': 'biceps',
  'lower arms': 'biceps',
  cardio: 'cardio',
};

const EQUIPMENT_MAP: Record<string, string> = {
  'body weight': 'bodyweight',
  weighted: 'bodyweight',
  barbell: 'barbell',
  'ez barbell': 'barbell',
  'olympic barbell': 'barbell',
  'trap bar': 'barbell',
  dumbbell: 'dumbbell',
  cable: 'cable',
  rope: 'cable',
  'leverage machine': 'machine',
  'sled machine': 'machine',
  'smith machine': 'machine',
  'skierg machine': 'machine',
  'elliptical machine': 'machine',
  'stepmill machine': 'machine',
  'upper body ergometer': 'machine',
  'stationary bike': 'machine',
  hammer: 'machine',
  assisted: 'machine',
  kettlebell: 'kettlebell',
  band: 'band',
  'resistance band': 'band',
};

/** Static holds and stretches are logged by time, not reps. */
const HOLD_NAME = /\b(plank|wall sit|dead hang|l-sit|hollow hold|isometric|static|hold|stretch)\b/i;

export function titleCase(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => w.replace(/(^|[-/(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase()))
    .join(' ');
}

export function mapMuscle(r: DatasetRecord): string {
  return TARGET_MUSCLE[r.target ?? ''] ?? BODY_PART_MUSCLE[r.body_part ?? r.category ?? ''] ?? 'full body';
}

export function mapEquipment(raw: string | undefined): string {
  return EQUIPMENT_MAP[raw ?? ''] ?? 'other';
}

export function mapType(r: DatasetRecord): ExerciseType {
  const eq = r.equipment ?? '';
  // Holds and stretches first: "Assisted Lying Calves Stretch" is a partner stretch, not an assisted pull-up.
  if (HOLD_NAME.test(r.name)) return 'duration';
  if (r.body_part === 'cardio' || r.target === 'cardiovascular system') return 'distance_time';
  if (eq === 'assisted' || /\bassisted\b.*\b(pull-up|chin-up|dip)\b/i.test(r.name)) return 'assisted_bodyweight';
  if (eq === 'weighted') return 'weighted_bodyweight';
  if (eq === 'body weight' || eq === 'wheel roller' || eq === 'roller') return 'bodyweight_reps';
  return 'weight_reps';
}

export function mapExercise(r: DatasetRecord): MappedExercise {
  return { name: titleCase(r.name), type: mapType(r), muscle: mapMuscle(r), equipment: mapEquipment(r.equipment) };
}
