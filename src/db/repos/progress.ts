import { and, asc, desc, eq, gte, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import { e1rm, pace, setVolumeKg } from '../../domain/metrics';
import { topSet } from '../../domain/setDisplay';
import type { ExerciseType, SetValues, Unit } from '../../domain/types';
import { distanceFromM, formatDuration, fromKg } from '../../domain/units';
import type { Db } from '../client';
import { exercises, workoutExercises, workoutSets, workouts } from '../schema';
import { getExercise, type Exercise } from './exercises';

export type Metric = 'best' | 'e1rm' | 'volume' | 'reps' | 'duration' | 'distance' | 'pace';

export interface Point {
  /** startedAt of the workout, epoch ms. */
  t: number;
  /** Stored units: kg, reps, seconds, metres, or seconds per km for pace. */
  v: number;
}

export interface WeekSummary {
  weekStart: number;
  workouts: number;
  volumeKg: number;
}

export interface DoneExercise {
  id: string;
  name: string;
  type: ExerciseType;
  lastStartedAt: number;
}

export const METRIC_LABEL: Record<Metric, string> = {
  best: 'BEST',
  e1rm: 'EST 1RM',
  volume: 'VOLUME',
  reps: 'REPS',
  duration: 'TIME',
  distance: 'DISTANCE',
  pace: 'PACE',
};

const M_PER_MI = 1609.344;

export function metricsFor(type: ExerciseType): Metric[] {
  switch (type) {
    case 'weight_reps':
      return ['best', 'e1rm', 'volume'];
    case 'bodyweight_reps':
      return ['reps'];
    case 'weighted_bodyweight':
      return ['best', 'reps', 'volume'];
    case 'assisted_bodyweight':
      return ['best', 'reps'];
    case 'duration':
      return ['duration'];
    case 'distance_time':
      return ['distance', 'pace'];
  }
}

/** True when a smaller value is the better one. */
export function isLowerBetter(metric: Metric, type: ExerciseType): boolean {
  if (metric === 'pace') return true;
  return metric === 'best' && type === 'assisted_bodyweight';
}

/** The value a metric takes over one workout's completed working sets, or null when none has one. */
function metricValue(metric: Metric, type: ExerciseType, sets: SetValues[]): number | null {
  let best: number | null = null;
  const keep = (v: number, lowerIsBetter = false) => {
    if (best === null || (lowerIsBetter ? v < best : v > best)) best = v;
  };
  switch (metric) {
    case 'best':
      for (const s of sets) if (s.kg != null) keep(s.kg, type === 'assisted_bodyweight');
      return best;
    case 'e1rm':
      for (const s of sets) if (s.kg != null && s.reps != null) keep(e1rm(s.kg, s.reps));
      return best;
    case 'volume': {
      let total: number | null = null;
      for (const s of sets) {
        if (s.kg == null || s.reps == null) continue;
        total = (total ?? 0) + setVolumeKg(type, s);
      }
      return total;
    }
    case 'reps':
      for (const s of sets) if (s.reps != null) keep(s.reps);
      return best;
    case 'duration':
      for (const s of sets) if (s.durationSec != null) keep(s.durationSec);
      return best;
    case 'distance':
      for (const s of sets) if (s.distanceM != null) keep(s.distanceM);
      return best;
    case 'pace':
      for (const s of sets) {
        const p = pace(s);
        if (p != null) keep(p * 1000, true);
      }
      return best;
  }
}

/** Epoch ms of the Monday 00:00 (local time) on or before `ms`. Uses Date setters, so DST is handled. */
export function weekStartOf(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/**
 * One point per finished workout that has the exercise. Only completed, non-warm-up sets count.
 * Points are ascending by startedAt, and a workout with no value for the metric is left out.
 */
export function exerciseSeries(db: Db, exerciseId: string, metric: Metric): Point[] {
  const exercise = getExercise(db, exerciseId);
  if (!exercise) return [];
  const rows = db
    .select({ workoutId: workouts.id, startedAt: workouts.startedAt, set: workoutSets })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workoutExercises.exerciseId, exerciseId),
        isNotNull(workouts.finishedAt),
        eq(workoutSets.completed, true),
        ne(workoutSets.setType, 'warmup'),
      ),
    )
    .orderBy(asc(workouts.startedAt), asc(workouts.id), asc(workoutSets.position))
    .all();

  const byWorkout = new Map<string, { startedAt: number; sets: SetValues[] }>();
  for (const r of rows) {
    const group = byWorkout.get(r.workoutId) ?? { startedAt: r.startedAt, sets: [] };
    group.sets.push(r.set);
    byWorkout.set(r.workoutId, group);
  }

  const points: Point[] = [];
  for (const { startedAt, sets } of byWorkout.values()) {
    const v = metricValue(metric, exercise.type, sets);
    if (v !== null) points.push({ t: startedAt, v });
  }
  return points;
}

/**
 * The last `weeks` Monday-based weeks, oldest first, ending with the current week. Weeks with no
 * workouts are included with zeros. Volume follows each exercise type's rules.
 */
export function weeklySummary(db: Db, weeks: number, now: number): WeekSummary[] {
  const current = new Date(weekStartOf(now));
  const starts: number[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(current);
    d.setDate(d.getDate() - 7 * i);
    starts.push(d.getTime());
  }
  const end = new Date(current);
  end.setDate(end.getDate() + 7);
  const windowStart = starts[0];
  const windowEnd = end.getTime();

  const summary: WeekSummary[] = starts.map((weekStart) => ({ weekStart, workouts: 0, volumeKg: 0 }));
  const indexOf = (startedAt: number): number => {
    for (let i = starts.length - 1; i >= 0; i--) if (startedAt >= starts[i]) return i;
    return -1;
  };

  const finished = db
    .select({ startedAt: workouts.startedAt })
    .from(workouts)
    .where(and(isNotNull(workouts.finishedAt), gte(workouts.startedAt, windowStart), lt(workouts.startedAt, windowEnd)))
    .all();
  for (const w of finished) {
    const i = indexOf(w.startedAt);
    if (i >= 0) summary[i].workouts += 1;
  }

  const sets = db
    .select({ startedAt: workouts.startedAt, type: exercises.type, set: workoutSets })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        isNotNull(workouts.finishedAt),
        gte(workouts.startedAt, windowStart),
        lt(workouts.startedAt, windowEnd),
        eq(workoutSets.completed, true),
        ne(workoutSets.setType, 'warmup'),
      ),
    )
    .all();
  for (const r of sets) {
    const i = indexOf(r.startedAt);
    if (i >= 0) summary[i].volumeKg += setVolumeKg(r.type, r.set);
  }

  return summary;
}

/** Exercises with a completed working set in a finished workout, most recently done first. */
export function exercisesDone(db: Db): DoneExercise[] {
  const rows = db
    .select({ id: exercises.id, name: exercises.name, type: exercises.type, startedAt: workouts.startedAt })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(and(isNotNull(workouts.finishedAt), eq(workoutSets.completed, true), ne(workoutSets.setType, 'warmup')))
    .orderBy(desc(workouts.startedAt))
    .all();

  const byId = new Map<string, DoneExercise>();
  for (const r of rows) {
    const found = byId.get(r.id);
    if (!found) byId.set(r.id, { id: r.id, name: r.name, type: r.type, lastStartedAt: r.startedAt });
  }
  return [...byId.values()];
}

/**
 * Up to `limit` exercises from finished workouts (completed working sets only), most recently
 * done first. Deleted exercises are left out, since they can no longer be picked.
 */
export function recentExercises(db: Db, limit = 5): Exercise[] {
  const last = sql<number>`max(${workouts.startedAt})`;
  return db
    .select({
      id: exercises.id,
      name: exercises.name,
      type: exercises.type,
      equipment: exercises.equipment,
      muscle: exercises.muscle,
      isCustom: exercises.isCustom,
      restSec: exercises.restSec,
    })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        isNotNull(workouts.finishedAt),
        eq(workoutSets.completed, true),
        ne(workoutSets.setType, 'warmup'),
        isNull(exercises.deletedAt),
      ),
    )
    .groupBy(exercises.id)
    .orderBy(desc(last), asc(exercises.name))
    .limit(limit)
    .all();
}

/**
 * For every exercise done in a finished workout, the top completed working set (see `topSet`) of
 * its most recent session. One query for the whole library, so a list never queries per row.
 */
export function lastTopSets(db: Db): Map<string, SetValues> {
  const rows = db
    .select({
      exerciseId: workoutExercises.exerciseId,
      weId: workoutExercises.id,
      type: exercises.type,
      kg: workoutSets.kg,
      reps: workoutSets.reps,
      rpe: workoutSets.rpe,
      durationSec: workoutSets.durationSec,
      distanceM: workoutSets.distanceM,
    })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(and(isNotNull(workouts.finishedAt), eq(workoutSets.completed, true), ne(workoutSets.setType, 'warmup')))
    .orderBy(desc(workouts.finishedAt), asc(workoutExercises.position), asc(workoutSets.position))
    .all();

  // The first workout-exercise seen for an exercise is its latest session; collect only its sets.
  const latest = new Map<string, { weId: string; type: ExerciseType; sets: SetValues[] }>();
  for (const r of rows) {
    const found = latest.get(r.exerciseId);
    const values = { kg: r.kg, reps: r.reps, rpe: r.rpe, durationSec: r.durationSec, distanceM: r.distanceM };
    if (!found) latest.set(r.exerciseId, { weId: r.weId, type: r.type, sets: [values] });
    else if (found.weId === r.weId) found.sets.push(values);
  }
  const out = new Map<string, SetValues>();
  for (const [id, { type, sets }] of latest) {
    const top = topSet(type, sets);
    if (top) out.set(id, top);
  }
  return out;
}

export function hasFinishedWorkouts(db: Db): boolean {
  return db.select({ id: workouts.id }).from(workouts).where(isNotNull(workouts.finishedAt)).limit(1).get() !== undefined;
}

/**
 * Converts stored points to display units: weights to kg or lb, distance to km or mi, and pace to
 * seconds per km or per mile. Times and reps are unchanged.
 */
export function toDisplay(metric: Metric, v: number, unit: Unit): number {
  switch (metric) {
    case 'best':
    case 'e1rm':
    case 'volume':
      return fromKg(v, unit);
    case 'distance':
      return distanceFromM(v, unit);
    case 'pace':
      return unit === 'lb' ? v * (M_PER_MI / 1000) : v;
    default:
      return v;
  }
}

export function displaySeries(metric: Metric, series: Point[], unit: Unit): Point[] {
  return series.map((p) => ({ t: p.t, v: toDisplay(metric, p.v, unit) }));
}

export function metricUnitLabel(metric: Metric, unit: Unit): string {
  const lb = unit === 'lb';
  switch (metric) {
    case 'best':
    case 'e1rm':
    case 'volume':
      return lb ? 'LB' : 'KG';
    case 'reps':
      return 'REPS';
    case 'duration':
      return 'TIME';
    case 'distance':
      return lb ? 'MI' : 'KM';
    case 'pace':
      return lb ? 'PER MI' : 'PER KM';
  }
}

const trim = (x: number) => String(Math.round(x * 100) / 100);

/** Formats a value already in display units. Pace and duration use m:ss. */
export function formatDisplay(metric: Metric, v: number): string {
  switch (metric) {
    case 'reps':
      return String(Math.round(v));
    case 'duration':
    case 'pace':
      return formatDuration(v);
    default:
      return trim(v);
  }
}

/** The best point in a series, or null. On a tie the earliest wins. */
export function bestPoint(metric: Metric, type: ExerciseType, series: Point[]): Point | null {
  const lower = isLowerBetter(metric, type);
  let best: Point | null = null;
  for (const p of series) {
    if (best === null || (lower ? p.v < best.v : p.v > best.v)) best = p;
  }
  return best;
}


export interface ExerciseStats {
  /** Top set of the latest finished session, in stored units, or null when never done. */
  last: SetValues | null;
  /** The best value of the exercise's main metric, already in display units, or null. */
  best: { metric: Metric; value: number } | null;
  /** Finished workouts that include the exercise. */
  times: number;
}

/** What the exercise detail screen shows under the demo. Reads only finished workouts and completed working sets. */
export function exerciseStats(db: Db, exerciseId: string, unit: Unit): ExerciseStats {
  const exercise = getExercise(db, exerciseId);
  if (!exercise) return { last: null, best: null, times: 0 };
  const metric = metricsFor(exercise.type)[0];
  const series = exerciseSeries(db, exerciseId, metric);
  const best = bestPoint(metric, exercise.type, series);
  // Times counts sessions even when the main metric has no value (for example a run with no distance).
  const times = exercisesDoneCount(db, exerciseId);
  return {
    last: lastTopSets(db).get(exerciseId) ?? null,
    best: best ? { metric, value: toDisplay(metric, best.v, unit) } : null,
    times,
  };
}

function exercisesDoneCount(db: Db, exerciseId: string): number {
  const row = db
    .select({ n: sql<number>`count(distinct ${workouts.id})` })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutSets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workoutExercises.exerciseId, exerciseId),
        isNotNull(workouts.finishedAt),
        eq(workoutSets.completed, true),
        ne(workoutSets.setType, 'warmup'),
      ),
    )
    .get();
  return Number(row?.n ?? 0);
}
