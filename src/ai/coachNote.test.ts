import { createTestDb } from '../db/testDb';
import { seedExercises } from '../db/seed';
import type { Db } from '../db/client';
import { getCoachNote } from '../db/repos/ai';
import { listExercises } from '../db/repos/exercises';
import { addExercise, completeSet, finishWorkout, getWorkout, startWorkout, updateSet } from '../db/repos/workouts';
import { coachSummaryText, requestCoachNote } from './coachNote';
import type { Transport } from './agent';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

let db: Db;
let exId: string;
function session(start: number, kg: number): string {
  const w = startWorkout(db, { name: 'Push' }, start);
  addExercise(db, w.id, exId);
  const id = getWorkout(db, w.id)!.exercises[0]!.sets[0]!.id;
  updateSet(db, id, { kg, reps: 5 });
  completeSet(db, id, start + 1000);
  finishWorkout(db, w.id, start + 60_000);
  return w.id;
}

beforeEach(() => {
  db = createTestDb();
  seedExercises(db);
  exId = listExercises(db, { search: 'bench' }).find((e) => e.type === 'weight_reps')!.id;
});

describe('coachSummaryText', () => {
  it('lists sets, PRs and last time', () => {
    const first = session(1_000_000, 80);
    const second = session(2_000_000, 85);
    const w = getWorkout(db, second)!;
    const prev = new Map([[exId, [{ kg: 80, reps: 5, rpe: null, durationSec: null, distanceM: null }]]]);
    const text = coachSummaryText(w, prev, '2026-12-06');
    expect(first).not.toBe(second);
    expect(text).toContain('"Push"');
    expect(text).toContain('85kg x 5 reps');
    expect(text).toContain('Last time: 80kg x 5 reps');
    expect(text).toContain('volume 400 kg vs 425 kg now');
  });
});

describe('requestCoachNote', () => {
  it('asks once in coach mode, saves the text and reuses it', async () => {
    const id = session(1_000_000, 80);
    const calls: unknown[] = [];
    const transport: Transport = async (body) => {
      calls.push(body);
      return { content: [{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'text', text: 'Solid session.' }], stop_reason: 'end_turn' };
    };
    expect(await requestCoachNote(db, id, transport, '2026-12-06')).toBe('Solid session.');
    expect(getCoachNote(db, id)).toBe('Solid session.');
    expect((calls[0] as { mode: string }).mode).toBe('coach');
    expect(await requestCoachNote(db, id, transport, '2026-12-06')).toBe('Solid session.');
    expect(calls).toHaveLength(1);
  });

  it('gives null and saves nothing when offline, refused or empty', async () => {
    const id = session(1_000_000, 80);
    const offline: Transport = async () => {
      throw new Error('Could not reach the server.');
    };
    expect(await requestCoachNote(db, id, offline, 'd')).toBeNull();
    expect(await requestCoachNote(db, id, async () => ({ refusal: true }), 'd')).toBeNull();
    expect(await requestCoachNote(db, id, async () => ({ content: [], stop_reason: 'end_turn' }), 'd')).toBeNull();
    expect(getCoachNote(db, id)).toBeNull();
  });
});
