import { createTestDb } from '../db/testDb';
import { seedExercises } from '../db/seed';
import type { Db } from '../db/client';
import { chatMessages, chatProposals, listChats } from '../db/repos/ai';
import { listExercises } from '../db/repos/exercises';
import { MAX_TOOL_ROUNDS, REFUSAL_TEXT, runLoop, sendTurn, type Transport } from './agent';
import type { AiTurnResponse } from '../sync/api';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

let db: Db;
beforeEach(() => {
  db = createTestDb();
  seedExercises(db);
});

const text = (t: string): AiTurnResponse => ({ content: [{ type: 'text', text: t }], stop_reason: 'end_turn' });
const toolUse = (...uses: [string, string, unknown][]): AiTurnResponse => ({
  content: [
    { type: 'thinking', thinking: 'hm', signature: 'sig' },
    ...uses.map(([id, name, input]) => ({ type: 'tool_use', id, name, input })),
  ],
  stop_reason: 'tool_use',
});
const script = (...responses: AiTurnResponse[]) => {
  const calls: { role: string; content: unknown }[][] = [];
  const transport: Transport = async (body) => {
    calls.push(JSON.parse(JSON.stringify(body.messages)));
    const r = responses.shift();
    if (!r) throw new Error('no more responses');
    return r;
  };
  return { calls, transport };
};
const NOW = () => 1_700_000_000_000;

describe('sendTurn', () => {
  it('stores the first question with the date and the plain answer', async () => {
    const s = script(text('Hello'));
    const { chatId, outcome } = await sendTurn(db, null, 'How am I doing?', s.transport, NOW, '2026-12-06');
    expect(outcome).toEqual({ status: 'done' });
    expect(listChats(db)[0]!.title).toBe('How am I doing?');
    expect(chatMessages(db, chatId).map((m) => m.content)).toEqual([
      'Today is 2026-12-06.\n\nHow am I doing?',
      [{ type: 'text', text: 'Hello' }],
    ]);
  });

  it('runs a tool and sends the result back, keeping thinking blocks unchanged', async () => {
    const s = script(toolUse(['t1', 'get_profile', {}]), text('You use kg.'));
    const { chatId, outcome } = await sendTurn(db, null, 'unit?', s.transport, NOW);
    expect(outcome.status).toBe('done');
    const msgs = chatMessages(db, chatId);
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect((msgs[1]!.content as { type: string }[])[0]).toEqual({ type: 'thinking', thinking: 'hm', signature: 'sig' });
    const result = (msgs[2]!.content as { type: string; tool_use_id: string; content: string }[])[0]!;
    expect(result).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(JSON.parse(result.content)).toMatchObject({ unit: 'kg' });
    // The second request carried the earlier messages unchanged.
    expect(s.calls[1]!.slice(0, 2)).toEqual(s.calls[0]!.concat([{ role: 'assistant', content: msgs[1]!.content }]));
  });

  it('answers parallel tool_use blocks in one user message, failures as is_error', async () => {
    const s = script(
      toolUse(['a', 'get_profile', {}], ['b', 'workout_detail', { workoutId: 'nope' }], ['c', 'bogus', {}]),
      text('ok'),
    );
    const { chatId } = await sendTurn(db, null, 'x', s.transport, NOW);
    const msgs = chatMessages(db, chatId);
    expect(msgs).toHaveLength(4);
    const results = msgs[2]!.content as { tool_use_id: string; is_error?: boolean }[];
    expect(results.map((r) => r.tool_use_id)).toEqual(['a', 'b', 'c']);
    expect(results.map((r) => !!r.is_error)).toEqual([false, true, true]);
  });

  it('stores a propose_routine proposal and writes no routine', async () => {
    const ex = listExercises(db)[0]!;
    const input = { name: 'Day A', exercises: [{ exerciseId: ex.id, sets: [{ reps: 5, weightKg: 60 }] }] };
    const s = script(toolUse(['p', 'propose_routine', input]), text('Here it is.'));
    const { chatId } = await sendTurn(db, null, 'plan', s.transport, NOW);
    const props = chatProposals(db, chatId);
    expect(props).toMatchObject([{ toolUseId: 'p', status: 'pending', payload: input }]);
    const msgs = chatMessages(db, chatId);
    expect(props[0]!.messageId).toBe(msgs[1]!.id);
    const r = (msgs[2]!.content as { content: string }[])[0]!;
    expect(JSON.parse(r.content)).toEqual({ status: 'shown_to_user' });
  });

  it('an unknown exerciseId is an error result and stores no proposal', async () => {
    const input = { name: 'X', exercises: [{ exerciseId: 'ghost', sets: [{ reps: 1 }] }] };
    const s = script(toolUse(['p', 'propose_routine', input]), text('sorry'));
    const { chatId } = await sendTurn(db, null, 'plan', s.transport, NOW);
    expect(chatProposals(db, chatId)).toEqual([]);
    expect((chatMessages(db, chatId)[2]!.content as { is_error: boolean }[])[0]!.is_error).toBe(true);
  });

  it('stops after the step cap with every tool_use answered', async () => {
    const many = Array.from({ length: MAX_TOOL_ROUNDS + 2 }, (_, i) => toolUse([`t${i}`, 'get_profile', {}]));
    const s = script(...many);
    const { chatId, outcome } = await sendTurn(db, null, 'loop', s.transport, NOW);
    expect(outcome).toEqual({ status: 'step_cap' });
    expect(s.calls).toHaveLength(MAX_TOOL_ROUNDS);
    const msgs = chatMessages(db, chatId);
    expect(msgs[msgs.length - 1]).toMatchObject({ role: 'assistant', content: [{ text: 'Stopped after 8 steps.' }] });
    expect(msgs[msgs.length - 2]!.role).toBe('user');
  });

  it('maps a refusal to a stored assistant note', async () => {
    const s = script({ refusal: true });
    const { chatId, outcome } = await sendTurn(db, null, 'x', s.transport, NOW);
    expect(outcome).toEqual({ status: 'refusal' });
    expect(chatMessages(db, chatId)[1]!.content).toEqual([{ type: 'text', text: REFUSAL_TEXT }]);
  });

  it('a network error keeps the saved user message, and Retry resends without duplicating it', async () => {
    const failing: Transport = async () => {
      throw new Error('Could not reach the server.');
    };
    const { chatId, outcome } = await sendTurn(db, null, 'hello', failing, NOW, '2026-12-06');
    expect(outcome).toEqual({ status: 'error', error: 'Could not reach the server.' });
    const before = chatMessages(db, chatId);
    expect(before).toHaveLength(1);

    const s = script(text('back'));
    expect((await runLoop(db, chatId, s.transport, NOW)).status).toBe('done');
    const after = chatMessages(db, chatId);
    expect(after).toHaveLength(2);
    expect(after[0]).toEqual(before[0]);
    expect(s.calls[0]).toHaveLength(1);
  });

  it('a later question in the same chat appends only', async () => {
    const s = script(text('one'), text('two'));
    const first = await sendTurn(db, null, 'q1', s.transport, NOW, '2026-12-06');
    await sendTurn(db, first.chatId, 'q2', s.transport, NOW);
    expect(chatMessages(db, first.chatId).map((m) => m.position)).toEqual([0, 1, 2, 3]);
    expect(s.calls[1]).toHaveLength(3);
  });
});
