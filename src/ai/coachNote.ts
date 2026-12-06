import type { Db } from '../db/client';
import { getCoachNote, saveCoachNote } from '../db/repos/ai';
import { getWorkout, previousSessionSets, workoutStats, type Workout } from '../db/repos/workouts';
import { setVolumeKg } from '../domain/metrics';
import type { ExerciseType, SetValues } from '../domain/types';
import type { Transport } from './agent';

function describeSet(s: SetValues): string {
  const parts: string[] = [];
  if (s.kg != null) parts.push(`${Math.round(s.kg * 10) / 10}kg`);
  if (s.reps != null) parts.push(`${s.reps} reps`);
  if (s.durationSec != null) parts.push(`${s.durationSec}s`);
  if (s.distanceM != null) parts.push(`${s.distanceM}m`);
  return parts.join(' x ') || 'set';
}

const volume = (type: ExerciseType, sets: (SetValues | null)[]) =>
  sets.reduce((sum, s) => sum + (s ? setVolumeKg(type, s) : 0), 0);

/**
 * The finished session as plain text for the coach: totals, then each exercise's working sets, its PRs and
 * the same exercise last time. Weights are in kg.
 */
export function coachSummaryText(
  w: Workout,
  previous: Map<string, (SetValues | null)[]>,
  today: string,
): string {
  const st = workoutStats(w);
  const minutes = Math.round(((w.finishedAt ?? w.startedAt) - w.startedAt) / 60000);
  const lines = [
    `Today is ${today}. I just finished a workout called "${w.name}" (${minutes} min).`,
    `Totals: ${Math.round(st.volumeKg)} kg volume, ${st.sets} sets, ${st.prs} sets with a PR. Weights are in kg.`,
  ];
  for (const ex of w.exercises) {
    const working = ex.sets.filter((s) => s.completed && s.setType !== 'warmup');
    if (working.length === 0) continue;
    const prs = [...new Set(working.flatMap((s) => s.prs))];
    const prev = previous.get(ex.exercise.id) ?? [];
    let line = `- ${ex.exercise.name}: ${working.map(describeSet).join(', ')}`;
    if (prs.length > 0) line += ` (PR: ${prs.join(', ')})`;
    if (prev.some((s) => s)) {
      line += `. Last time: ${prev.filter((s): s is SetValues => !!s).map(describeSet).join(', ')}`;
      line += ` (volume ${Math.round(volume(ex.exercise.type, prev))} kg vs ${Math.round(volume(ex.exercise.type, working))} kg now)`;
    } else {
      line += '. First time logged.';
    }
    lines.push(line);
  }
  if (w.note.trim()) lines.push(`My note: ${w.note.trim()}`);
  return lines.join('\n');
}

/**
 * Asks the coach about a finished workout, saves the answer and returns it. Returns the saved note without
 * asking when one exists. Never throws: offline, a refusal or a server error all give null, with nothing shown.
 */
export async function requestCoachNote(db: Db, workoutId: string, transport: Transport, today: string): Promise<string | null> {
  try {
    const existing = getCoachNote(db, workoutId);
    if (existing) return existing;
    const w = getWorkout(db, workoutId);
    if (!w || w.finishedAt === null) return null;
    const previous = new Map<string, (SetValues | null)[]>();
    for (const ex of w.exercises) previous.set(ex.exercise.id, previousSessionSets(db, ex.exercise.id, w.id));
    const res = await transport({ mode: 'coach', messages: [{ role: 'user', content: coachSummaryText(w, previous, today) }] });
    if (res.refusal) return null;
    const text = (res.content as { type?: string; text?: string }[])
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('\n')
      .trim();
    if (!text) return null;
    saveCoachNote(db, workoutId, text, Date.now());
    return text;
  } catch {
    return null;
  }
}
