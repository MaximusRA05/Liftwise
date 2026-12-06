import type { Db } from '../db/client';
import { addProposal } from '../db/repos/ai';
import { getExercise, listExercises } from '../db/repos/exercises';
import { exerciseSeries, metricsFor, weeklySummary } from '../db/repos/progress';
import { listRoutines } from '../db/repos/routines';
import { getSettings } from '../db/repos/settings';
import { getWorkout, listWorkouts, workoutStats } from '../db/repos/workouts';
import { limitedJson, parseProposal } from '../domain/aiTools';

export interface ToolContext {
  db: Db;
  now: number;
  /** The assistant message that holds the tool_use, and the tool_use id. A proposal is stored against them. */
  messageId: string;
  toolUseId: string;
}

export interface ToolResult {
  content: string;
  isError: boolean;
}

const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;
const day = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback;
const str = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required`);
  return v;
};

function run(name: string, input: Record<string, unknown>, ctx: ToolContext): unknown {
  const { db, now } = ctx;
  switch (name) {
    case 'get_profile':
      return { unit: getSettings(db).unit, today: day(now), note: 'All weights from tools are in kg.' };
    case 'list_exercises': {
      const search = typeof input.query === 'string' && input.query.trim() ? input.query.trim() : undefined;
      return listExercises(db, { search }).map((e) => ({ id: e.id, name: e.name, type: e.type, muscle: e.muscle, equipment: e.equipment }));
    }
    case 'recent_workouts':
      return listWorkouts(db, clamp(input.limit, 1, 20, 5)).map((w) => {
        const st = workoutStats(w);
        return {
          id: w.id,
          date: day(w.startedAt),
          name: w.name,
          volumeKg: round(st.volumeKg),
          sets: st.sets,
          prs: st.prs,
          exercises: w.exercises.map((e) => e.exercise.name),
        };
      });
    case 'workout_detail': {
      const w = getWorkout(db, str(input.workoutId, 'workoutId'));
      if (!w) throw new Error('Workout not found');
      return {
        id: w.id,
        date: day(w.startedAt),
        name: w.name,
        note: w.note,
        exercises: w.exercises.map((e) => ({
          exerciseId: e.exercise.id,
          name: e.exercise.name,
          type: e.exercise.type,
          sets: e.sets
            .filter((s) => s.completed)
            .map((s) => ({ type: s.setType, kg: s.kg, reps: s.reps, rpe: s.rpe, durationSec: s.durationSec, distanceM: s.distanceM, prs: s.prs })),
        })),
      };
    }
    case 'exercise_history': {
      const ex = getExercise(db, str(input.exerciseId, 'exerciseId'));
      if (!ex) throw new Error('Exercise not found');
      const metric = metricsFor(ex.type)[0]!;
      return {
        exercise: ex.name,
        metric,
        units: 'kg for best/e1rm/volume, reps, seconds, metres, seconds per km for pace',
        points: exerciseSeries(db, ex.id, metric)
          .slice(-30)
          .map((p) => ({ date: day(p.t), value: round(p.v, 2) })),
      };
    }
    case 'weekly_summary':
      return weeklySummary(db, clamp(input.weeks, 1, 26, 8), now).map((w) => ({
        weekStarting: day(w.weekStart),
        workouts: w.workouts,
        volumeKg: round(w.volumeKg),
      }));
    case 'list_routines':
      return listRoutines(db).map((r) => ({
        id: r.id,
        name: r.name,
        exercises: r.exercises.map((e) => ({
          exerciseId: e.exercise.id,
          name: e.exercise.name,
          restSec: e.restSec,
          sets: e.targets.map((t) => ({ reps: t.reps, weightKg: t.kg, durationSec: t.durationSec, distanceM: t.distanceM })),
        })),
      }));
    case 'propose_routine': {
      const parsed = parseProposal(input);
      if (!parsed.ok) throw new Error(parsed.error);
      for (const e of parsed.value.exercises) {
        if (!getExercise(db, e.exerciseId)) throw new Error(`Unknown exerciseId: ${e.exerciseId}`);
      }
      addProposal(db, { messageId: ctx.messageId, toolUseId: ctx.toolUseId, payload: parsed.value }, now);
      return { status: 'shown_to_user' };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/** Runs one tool. Any failure becomes an error result with a short reason; it never throws. */
export function runTool(name: string, input: unknown, ctx: ToolContext): ToolResult {
  try {
    const obj = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
    return { content: limitedJson(run(name, obj, ctx)), isError: false };
  } catch (e) {
    return { content: e instanceof Error ? e.message : 'Tool failed', isError: true };
  }
}
