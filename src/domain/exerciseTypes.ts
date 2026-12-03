import type { ExerciseType, SetField } from './types';

export interface TypeConfig {
  fields: SetField[];
  dialTabs: SetField[];
  tabLabels: Partial<Record<SetField, string>>;
  hasVolume: boolean;
}

export const TYPE_CONFIG: Record<ExerciseType, TypeConfig> = {
  weight_reps: {
    fields: ['kg', 'reps', 'rpe'],
    dialTabs: ['kg', 'reps', 'rpe'],
    tabLabels: { kg: 'KG', reps: 'REPS', rpe: 'RPE' },
    hasVolume: true,
  },
  bodyweight_reps: {
    fields: ['reps', 'rpe'],
    dialTabs: ['reps', 'rpe'],
    tabLabels: { reps: 'REPS', rpe: 'RPE' },
    hasVolume: false,
  },
  weighted_bodyweight: {
    fields: ['kg', 'reps', 'rpe'],
    dialTabs: ['kg', 'reps', 'rpe'],
    tabLabels: { kg: '+KG', reps: 'REPS', rpe: 'RPE' },
    hasVolume: true,
  },
  assisted_bodyweight: {
    fields: ['kg', 'reps', 'rpe'],
    dialTabs: ['kg', 'reps', 'rpe'],
    tabLabels: { kg: '−KG', reps: 'REPS', rpe: 'RPE' },
    hasVolume: false,
  },
  duration: {
    fields: ['durationSec', 'kg'],
    dialTabs: ['durationSec'],
    tabLabels: { durationSec: 'TIME' },
    hasVolume: false,
  },
  distance_time: {
    fields: ['distanceM', 'durationSec'],
    dialTabs: ['distanceM', 'durationSec'],
    tabLabels: { distanceM: 'DIST', durationSec: 'TIME' },
    hasVolume: false,
  },
};
