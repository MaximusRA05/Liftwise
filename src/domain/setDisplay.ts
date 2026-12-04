import { TYPE_CONFIG } from './exerciseTypes';
import { formatDistance, formatDuration, formatWeight } from './units';
import type { ExerciseType, SetField, SetValues, Unit } from './types';

const DEFAULT_LABELS: Record<SetField, string> = {
  kg: 'KG',
  reps: 'REPS',
  rpe: 'RPE',
  durationSec: 'TIME',
  distanceM: 'DIST',
};

/** Column label for a field of an exercise type. Duration and bodyweight kg get their own wording. */
export function fieldLabel(type: ExerciseType, field: SetField): string {
  const configured = TYPE_CONFIG[type].tabLabels[field];
  if (configured) return configured;
  if (field === 'kg') return type === 'assisted_bodyweight' ? '−KG' : '+KG';
  return DEFAULT_LABELS[field];
}

/** One field's value in the user's unit, or '—' when empty. `kg` is stored kilograms. */
export function formatFieldValue(field: SetField, value: number | null, unit: Unit): string {
  if (value == null) return '—';
  switch (field) {
    case 'kg':
      return formatWeight(value, unit);
    case 'durationSec':
      return formatDuration(value);
    case 'distanceM':
      return formatDistance(value, unit);
    default:
      return String(value);
  }
}

/** Compact previous-session summary for a set, e.g. `80 × 8` or `5:00`. */
export function formatPrev(type: ExerciseType, unit: Unit, prev: SetValues | null): string {
  if (!prev) return '—';
  const fields = TYPE_CONFIG[type].fields;
  const parts: string[] = [];
  if (fields.includes('distanceM') && prev.distanceM != null) parts.push(formatDistance(prev.distanceM, unit));
  if (fields.includes('durationSec') && prev.durationSec != null) parts.push(formatDuration(prev.durationSec));
  if (fields.includes('kg') && prev.kg != null) {
    const weight = formatWeight(prev.kg, unit);
    parts.push(fields.includes('reps') && prev.reps != null ? `${weight} × ${prev.reps}` : weight);
  } else if (fields.includes('reps') && prev.reps != null) {
    parts.push(String(prev.reps));
  }
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/**
 * The best set of one session, the one a `LAST:[…]` summary shows: longest distance, else longest
 * time, else heaviest weight (lightest assistance for assisted bodyweight) with reps breaking ties,
 * else most reps. Null when there are no sets.
 */
export function topSet(type: ExerciseType, sets: readonly SetValues[]): SetValues | null {
  const fields = TYPE_CONFIG[type].fields;
  const lowerKgBetter = type === 'assisted_bodyweight';
  const score = (s: SetValues): [number, number] => {
    if (fields.includes('distanceM')) return [s.distanceM ?? -Infinity, s.durationSec ?? -Infinity];
    if (fields.includes('durationSec')) return [s.durationSec ?? -Infinity, s.kg ?? -Infinity];
    if (fields.includes('kg')) {
      const kg = s.kg == null ? -Infinity : lowerKgBetter ? -s.kg : s.kg;
      return [kg, s.reps ?? -Infinity];
    }
    return [s.reps ?? -Infinity, 0];
  };
  let best: SetValues | null = null;
  let bestScore: [number, number] = [-Infinity, -Infinity];
  for (const s of sets) {
    const sc = score(s);
    if (best === null || sc[0] > bestScore[0] || (sc[0] === bestScore[0] && sc[1] > bestScore[1])) {
      best = s;
      bestScore = sc;
    }
  }
  return best;
}
