import type { ExerciseType, PrKind, SetValues } from './types';
import { e1rm, pace } from './metrics';

export interface Bests {
  heaviestKg: number | null;
  bestE1rm: number | null;
  /** Key: weight in kg rounded to 3 decimals. Value: most reps at that weight. */
  repsAtKg: Record<string, number>;
  mostReps: number | null;
  /** Key: reps rounded to 3 decimals. Value: least assistance (kg) at that rep count. */
  leastAssistAtReps: Record<string, number>;
  longestSec: number | null;
  longestM: number | null;
  fastestPace: number | null;
}

export const EMPTY_BESTS: Bests = Object.freeze({
  heaviestKg: null,
  bestE1rm: null,
  repsAtKg: {},
  mostReps: null,
  leastAssistAtReps: {},
  longestSec: null,
  longestM: null,
  fastestPace: null,
});

const EPS = 1e-6;

function keyOf(x: number): string {
  return String(Math.round(x * 1000) / 1000);
}

/** True when `value` strictly beats `best` by more than EPS. A missing best counts as beaten. */
function beats(value: number, best: number | null | undefined, lowerIsBetter = false): boolean {
  if (best == null) return true;
  return lowerIsBetter ? value < best - EPS : value > best + EPS;
}

/** Bests are empty until at least one set has been applied. */
function hasNoBests(b: Bests): boolean {
  return (
    b.heaviestKg == null &&
    b.bestE1rm == null &&
    Object.keys(b.repsAtKg).length === 0 &&
    b.mostReps == null &&
    Object.keys(b.leastAssistAtReps).length === 0 &&
    b.longestSec == null &&
    b.longestM == null &&
    b.fastestPace == null
  );
}

/** PR kinds this set achieves against the stored bests. The first ever set returns []. */
export function detectPrs(type: ExerciseType, s: SetValues, bests: Bests): PrKind[] {
  if (hasNoBests(bests)) return [];
  const kinds: PrKind[] = [];
  const { kg, reps, durationSec, distanceM } = s;

  switch (type) {
    case 'weight_reps':
      if (kg != null && beats(kg, bests.heaviestKg)) kinds.push('heaviest');
      if (kg != null && reps != null) {
        if (beats(e1rm(kg, reps), bests.bestE1rm)) kinds.push('e1rm');
        if (beats(reps, bests.repsAtKg[keyOf(kg)])) kinds.push('repsAtWeight');
      }
      break;
    case 'bodyweight_reps':
      if (reps != null && beats(reps, bests.mostReps)) kinds.push('mostReps');
      break;
    case 'weighted_bodyweight':
      if (kg != null && beats(kg, bests.heaviestKg)) kinds.push('heaviest');
      if (reps != null && beats(reps, bests.mostReps)) kinds.push('mostReps');
      break;
    case 'assisted_bodyweight':
      if (kg != null && reps != null && beats(kg, bests.leastAssistAtReps[keyOf(reps)], true)) {
        kinds.push('leastAssist');
      }
      if (reps != null && beats(reps, bests.mostReps)) kinds.push('mostReps');
      break;
    case 'duration':
      if (durationSec != null && beats(durationSec, bests.longestSec)) kinds.push('longestTime');
      break;
    case 'distance_time': {
      if (distanceM != null && beats(distanceM, bests.longestM)) kinds.push('longestDistance');
      const p = pace(s);
      if (p != null && beats(p, bests.fastestPace, true)) kinds.push('fastestPace');
      break;
    }
  }
  return kinds;
}

/** Returns new bests with this set folded in. Never mutates `bests`. */
export function applyToBests(type: ExerciseType, s: SetValues, bests: Bests): Bests {
  const b: Bests = {
    ...bests,
    repsAtKg: { ...bests.repsAtKg },
    leastAssistAtReps: { ...bests.leastAssistAtReps },
  };
  const { kg, reps, durationSec, distanceM } = s;
  const max = (cur: number | null, v: number) => (cur == null ? v : Math.max(cur, v));
  const min = (cur: number | null, v: number) => (cur == null ? v : Math.min(cur, v));

  switch (type) {
    case 'weight_reps':
      if (kg != null) b.heaviestKg = max(b.heaviestKg, kg);
      if (kg != null && reps != null) {
        b.bestE1rm = max(b.bestE1rm, e1rm(kg, reps));
        const k = keyOf(kg);
        b.repsAtKg[k] = max(b.repsAtKg[k] ?? null, reps);
      }
      break;
    case 'bodyweight_reps':
      if (reps != null) b.mostReps = max(b.mostReps, reps);
      break;
    case 'weighted_bodyweight':
      if (kg != null) b.heaviestKg = max(b.heaviestKg, kg);
      if (reps != null) b.mostReps = max(b.mostReps, reps);
      break;
    case 'assisted_bodyweight':
      if (kg != null && reps != null) {
        const k = keyOf(reps);
        b.leastAssistAtReps[k] = min(b.leastAssistAtReps[k] ?? null, kg);
      }
      if (reps != null) b.mostReps = max(b.mostReps, reps);
      break;
    case 'duration':
      if (durationSec != null) b.longestSec = max(b.longestSec, durationSec);
      break;
    case 'distance_time': {
      if (distanceM != null) b.longestM = max(b.longestM, distanceM);
      const p = pace(s);
      if (p != null) b.fastestPace = min(b.fastestPace, p);
      break;
    }
  }
  return b;
}

/** PR kinds for each set in chronological order. Callers filter out warm-ups before calling. */
export function computePrsForHistory(type: ExerciseType, sets: SetValues[]): PrKind[][] {
  let bests = EMPTY_BESTS;
  return sets.map((s) => {
    const kinds = detectPrs(type, s, bests);
    bests = applyToBests(type, s, bests);
    return kinds;
  });
}
