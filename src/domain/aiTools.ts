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

/** One-line grey summary of a tool round, e.g. "Checked your workouts". */
export function toolRoundLabel(names: string[]): string {
  const labels: Record<string, string> = {
    get_profile: 'settings',
    list_exercises: 'exercises',
    recent_workouts: 'workouts',
    workout_detail: 'workout',
    exercise_history: 'exercise history',
    weekly_summary: 'weekly totals',
    list_routines: 'routines',
    propose_routine: 'routine',
  };
  const uniq = [...new Set(names.map((n) => labels[n] ?? n))];
  return `Checked your ${uniq.join(', ')}`;
}

const FOLLOWUPS_LINE = /(?:^|\n)[ \t]*FOLLOWUPS:([^\n]*)\s*$/i;

/**
 * Splits the coach's final `FOLLOWUPS: a | b` line off an answer. Returns at most 2 questions; when the line
 * is missing or has no questions, the text comes back unchanged.
 */
export function splitFollowUps(text: string): { text: string; followUps: string[] } {
  const m = FOLLOWUPS_LINE.exec(text);
  if (!m) return { text, followUps: [] };
  const followUps = m[1]
    .split('|')
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, 2);
  if (followUps.length === 0) return { text, followUps: [] };
  return { text: text.slice(0, m.index).trim(), followUps };
}

// --- Chat display ---

export type ChatItem =
  | { kind: 'user'; key: string; text: string }
  | { kind: 'assistant'; key: string; text: string; followUps: string[] }
  | { kind: 'tools'; key: string; label: string }
  | { kind: 'proposal'; key: string; toolUseId: string };

interface Block {
  type?: string;
  text?: string;
  name?: string;
  id?: string;
}

const DATE_PREFIX = /^Today is \d{4}-\d{2}-\d{2}\.\n\n/;

/**
 * What the chat screen shows for stored messages: the user's text (without the date line), the assistant's
 * text (follow-up line stripped), a card where propose_routine was called, and one grey line per run of tool
 * rounds. The tool line goes after the answer it led to: it is held back until the next assistant text
 * (or the end of that turn) and then emitted just after it. Thinking blocks and tool results are never shown.
 */
export function chatItems(messages: { id: string; role: 'user' | 'assistant'; content: unknown }[]): ChatItem[] {
  const items: ChatItem[] = [];
  let pending: ChatItem[] = [];
  const flush = () => {
    items.push(...pending);
    pending = [];
  };
  for (const m of messages) {
    if (m.role === 'user') {
      if (typeof m.content === 'string') {
        flush();
        items.push({ kind: 'user', key: m.id, text: m.content.replace(DATE_PREFIX, '') });
      }
      continue; // tool_result messages
    }
    const blocks = (Array.isArray(m.content) ? m.content : []) as Block[];
    const raw = blocks
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('\n\n')
      .trim();
    if (raw) {
      const { text, followUps } = splitFollowUps(raw);
      items.push({ kind: 'assistant', key: `${m.id}:text`, text, followUps });
      flush();
    }
    const uses = blocks.filter((b) => b.type === 'tool_use');
    const reads = uses.filter((b) => b.name !== 'propose_routine').map((b) => b.name ?? '');
    if (reads.length > 0) pending.push({ kind: 'tools', key: `${m.id}:tools`, label: toolRoundLabel(reads) });
    for (const u of uses) {
      if (u.name === 'propose_routine' && u.id) items.push({ kind: 'proposal', key: `${m.id}:${u.id}`, toolUseId: u.id });
    }
  }
  flush();
  return items;
}

/** True when the last stored message is the user's own question with no answer yet (a failed send). */
export function needsRetry(messages: { role: 'user' | 'assistant'; content: unknown }[]): boolean {
  const last = messages[messages.length - 1];
  return !!last && last.role === 'user';
}

/** "3 × 5 @ 60 kg" for runs of identical sets, joined with " · ". `fmtKg` formats a kg value in the user's unit. */
export function describeSets(sets: ProposalSet[], unitLabel: string, fmtKg: (kg: number) => string): string {
  const one = (s: ProposalSet) => {
    const parts: string[] = [];
    if (s.reps != null) parts.push(`${s.reps}`);
    if (s.durationSec != null) parts.push(`${s.durationSec} s`);
    if (s.distanceM != null) parts.push(`${s.distanceM} m`);
    let out = parts.join(' · ') || 'set';
    if (s.weightKg != null) out += ` @ ${fmtKg(s.weightKg)} ${unitLabel}`;
    return out;
  };
  const runs: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = one(s);
    const last = runs[runs.length - 1];
    if (last && last.text === text) last.n += 1;
    else runs.push({ text, n: 1 });
  }
  return runs.map((r) => (r.n > 1 ? `${r.n} × ${r.text}` : r.text)).join(' · ');
}

/** Short, plain reason for a failed coach request. `status` is the HTTP status, or 0 when the server can't be reached. */
export function coachErrorText(status: number | undefined, message: string): string {
  if (status === 0) return 'Needs internet';
  if (status === 401) return 'Sign in to use the coach.';
  if (message === 'ai_not_configured') return "The coach isn't set up on the server yet.";
  if (message === 'daily_limit') return "You've reached today's coach limit. Try again tomorrow.";
  if (status === 429) return 'The coach is busy. Try again in a minute.';
  // No status: it failed on this device, so the reason is worth showing.
  if (status === undefined && message) return `The coach couldn't answer: ${message}`;
  return "The coach couldn't answer. Try again.";
}

/** The follow-ups of the latest answer, or none once a newer question follows it. */
/** While the coach is still thinking, drop the "checked" lines of the unfinished turn: the thinking frame names them. */
export function withoutPendingTools(items: ChatItem[]): ChatItem[] {
  let end = items.length;
  while (end > 0 && items[end - 1].kind === 'tools') end--;
  return end === items.length ? items : items.slice(0, end);
}

export function latestFollowUps(items: ChatItem[]): string[] {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === 'user') return [];
    if (it.kind === 'assistant') return it.followUps;
  }
  return [];
}

export type HistoryRow<C> =
  | { kind: 'label'; key: string; label: 'TODAY' | 'EARLIER' }
  | { kind: 'chat'; key: string; chat: C; when: string };

/** Chat list rows grouped under TODAY and EARLIER (local days), newest first. `when` is the time today, else a short date. */
export function historyRows<C extends { id: string; updatedAt: number }>(chats: C[], now: number): HistoryRow<C>[] {
  const p = (n: number) => String(n).padStart(2, '0');
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
  const row = (chat: C, today: boolean): HistoryRow<C> => {
    const d = new Date(chat.updatedAt);
    const when = today ? `${p(d.getHours())}:${p(d.getMinutes())}` : `${p(d.getDate())}.${p(d.getMonth() + 1)}`;
    return { kind: 'chat', key: chat.id, chat, when };
  };
  const today = sorted.filter((c) => c.updatedAt >= start.getTime());
  const earlier = sorted.filter((c) => c.updatedAt < start.getTime());
  const out: HistoryRow<C>[] = [];
  if (today.length) out.push({ kind: 'label', key: 'l-today', label: 'TODAY' }, ...today.map((c) => row(c, true)));
  if (earlier.length) out.push({ kind: 'label', key: 'l-earlier', label: 'EARLIER' }, ...earlier.map((c) => row(c, false)));
  return out;
}

/**
 * What the coach is doing right now, for the thinking frame: "Checking your workouts" for the latest lookup
 * of the turn in progress (everything after the last question), or "Thinking" before the first one.
 */
export function lookupLabel(messages: { role: 'user' | 'assistant'; content: unknown }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') {
      if (typeof m.content === 'string') break; // the question that started this turn
      continue; // tool_result messages
    }
    const blocks = (Array.isArray(m.content) ? m.content : []) as Block[];
    const reads = blocks.filter((b) => b.type === 'tool_use' && b.name !== 'propose_routine').map((b) => b.name ?? '');
    if (reads.length > 0) return toolRoundLabel(reads).replace(/^Checked/, 'Checking');
  }
  return 'Thinking';
}

/** True once the coach's last stored message is a reply with no lookup left to run (the turn is answered). */
export function turnAnswered(messages: { role: 'user' | 'assistant'; content: unknown }[]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'assistant') return false;
  const blocks = (Array.isArray(last.content) ? last.content : []) as Block[];
  return !blocks.some((b) => b.type === 'tool_use');
}
