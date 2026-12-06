// Pure validation and mapping for the AI coach's tools. No React, no DB.

export const MAX_TOOL_RESULT_CHARS = 20000;
export const MAX_PROPOSAL_EXERCISES = 20;
export const MAX_PROPOSAL_SETS = 20;

export interface ProposalSet {
  reps?: number;
  weightKg?: number;
  durationSec?: number;
  distanceM?: number;
}

export interface ProposalExercise {
  exerciseId: string;
  sets: ProposalSet[];
  restSec?: number;
}

export interface Proposal {
  routineId?: string;
  name: string;
  exercises: ProposalExercise[];
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function optNumber(o: Record<string, unknown>, key: string, opts: { int?: boolean; max: number }): Parsed<number | undefined> {
  const v = o[key];
  if (v === undefined || v === null) return { ok: true, value: undefined };
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > opts.max || (opts.int && !Number.isInteger(v))) {
    return { ok: false, error: `${key} must be a ${opts.int ? 'whole ' : ''}number from 0 to ${opts.max}` };
  }
  return { ok: true, value: v };
}

/** Checks the shape of a propose_routine input. Whether the exercise ids exist is checked by proposalToRoutine. */
export function parseProposal(input: unknown): Parsed<Proposal> {
  if (!isObj(input)) return { ok: false, error: 'input must be an object' };
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) return { ok: false, error: 'name is required' };
  if (input.routineId !== undefined && input.routineId !== null && typeof input.routineId !== 'string') {
    return { ok: false, error: 'routineId must be a string' };
  }
  if (!Array.isArray(input.exercises) || input.exercises.length === 0) {
    return { ok: false, error: 'exercises must be a non-empty list' };
  }
  if (input.exercises.length > MAX_PROPOSAL_EXERCISES) {
    return { ok: false, error: `at most ${MAX_PROPOSAL_EXERCISES} exercises` };
  }
  const exercises: ProposalExercise[] = [];
  for (const raw of input.exercises) {
    if (!isObj(raw) || typeof raw.exerciseId !== 'string' || !raw.exerciseId) {
      return { ok: false, error: 'each exercise needs an exerciseId' };
    }
    if (!Array.isArray(raw.sets) || raw.sets.length === 0 || raw.sets.length > MAX_PROPOSAL_SETS) {
      return { ok: false, error: `each exercise needs 1 to ${MAX_PROPOSAL_SETS} sets` };
    }
    const sets: ProposalSet[] = [];
    for (const rs of raw.sets) {
      if (!isObj(rs)) return { ok: false, error: 'each set must be an object' };
      const reps = optNumber(rs, 'reps', { int: true, max: 1000 });
      const weightKg = optNumber(rs, 'weightKg', { max: 2000 });
      const durationSec = optNumber(rs, 'durationSec', { int: true, max: 86400 });
      const distanceM = optNumber(rs, 'distanceM', { max: 1_000_000 });
      for (const r of [reps, weightKg, durationSec, distanceM]) if (!r.ok) return r;
      const set: ProposalSet = {};
      if (reps.ok && reps.value !== undefined) set.reps = reps.value;
      if (weightKg.ok && weightKg.value !== undefined) set.weightKg = weightKg.value;
      if (durationSec.ok && durationSec.value !== undefined) set.durationSec = durationSec.value;
      if (distanceM.ok && distanceM.value !== undefined) set.distanceM = distanceM.value;
      sets.push(set);
    }
    const rest = optNumber(raw, 'restSec', { int: true, max: 3600 });
    if (!rest.ok) return rest;
    const ex: ProposalExercise = { exerciseId: raw.exerciseId, sets };
    if (rest.value !== undefined) ex.restSec = rest.value;
    exercises.push(ex);
  }
  const value: Proposal = { name, exercises };
  if (typeof input.routineId === 'string' && input.routineId) value.routineId = input.routineId;
  return { ok: true, value };
}

/** The shape of a routine as `saveRoutine` takes it, with the exercise type left to the caller. */
export interface RoutineDraft<E> {
  id?: string;
  name: string;
  exercises: {
    id: string;
    exercise: E;
    position: number;
    supersetGroup: null;
    restSec: number | null;
    targets: { setType: 'normal'; kg: number | null; reps: number | null; rpe: null; durationSec: number | null; distanceM: number | null }[];
  }[];
}

/**
 * Maps a proposal to a routine to save. `lookup` returns the exercise for an id, or null when it no longer
 * exists; every exercise must resolve, so a proposal is re-checked at save time.
 */
export function proposalToRoutine<E>(p: Proposal, lookup: (id: string) => E | null): Parsed<RoutineDraft<E>> {
  const exercises: RoutineDraft<E>['exercises'] = [];
  for (const [i, pe] of p.exercises.entries()) {
    const exercise = lookup(pe.exerciseId);
    if (!exercise) return { ok: false, error: `Unknown exerciseId: ${pe.exerciseId}` };
    exercises.push({
      id: '',
      exercise,
      position: i,
      supersetGroup: null,
      restSec: pe.restSec ?? null,
      targets: pe.sets.map((s) => ({
        setType: 'normal' as const,
        kg: s.weightKg ?? null,
        reps: s.reps ?? null,
        rpe: null,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
      })),
    });
  }
  return { ok: true, value: { ...(p.routineId ? { id: p.routineId } : {}), name: p.name, exercises } };
}

/**
 * A tool result as a JSON string under the size cap. A list that is too long loses items from its end;
 * anything else that is too long becomes a short note.
 */
export function limitedJson(value: unknown, max = MAX_TOOL_RESULT_CHARS): string {
  let text = JSON.stringify(value);
  if (text.length <= max) return text;
  if (Array.isArray(value)) {
    let lo = 0;
    let hi = value.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (JSON.stringify({ truncated: true, items: value.slice(0, mid) }).length <= max) lo = mid;
      else hi = mid - 1;
    }
    text = JSON.stringify({ truncated: true, shown: lo, total: value.length, items: value.slice(0, lo) });
    if (text.length <= max) return text;
  }
  return JSON.stringify({ truncated: true, error: 'result too large' });
}

/** One-line grey summary of a tool round, e.g. "Looked at recent workouts". */
export function toolRoundLabel(names: string[]): string {
  const labels: Record<string, string> = {
    get_profile: 'your settings',
    list_exercises: 'exercises',
    recent_workouts: 'recent workouts',
    workout_detail: 'a workout',
    exercise_history: 'exercise history',
    weekly_summary: 'weekly totals',
    list_routines: 'your routines',
    propose_routine: 'a routine',
  };
  const uniq = [...new Set(names.map((n) => labels[n] ?? n))];
  return `Looked at ${uniq.join(', ')}`;
}
