import { eq } from 'drizzle-orm';
import { createTestDb } from '../testDb';
import type { Db } from '../client';
import { aiMessages, aiProposals, workouts } from '../schema';
import {
  addProposal,
  appendMessage,
  chatMessages,
  chatProposals,
  createChat,
  deleteChat,
  getCoachNote,
  listChats,
  saveCoachNote,
  setProposalStatus,
} from './ai';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

let db: Db;
beforeEach(() => {
  db = createTestDb();
});

describe('chats and messages', () => {
  it('titles a chat with the first 40 characters', () => {
    const c = createChat(db, '  How is my bench press trending over the last three months?  ', 1);
    expect(c.title).toBe('How is my bench press trending over the');
    expect(createChat(db, '   ', 1).title).toBe('New chat');
  });

  it('keeps order and round-trips content unchanged, thinking blocks included', () => {
    const c = createChat(db, 'hi', 1);
    const assistant = [
      { type: 'thinking', thinking: 'hmm', signature: 'sig==' },
      { type: 'tool_use', id: 'tu1', name: 'get_profile', input: {} },
    ];
    appendMessage(db, c.id, 'user', 'hi', 2);
    appendMessage(db, c.id, 'assistant', assistant, 3);
    appendMessage(db, c.id, 'user', [{ type: 'tool_result', tool_use_id: 'tu1', content: '{}' }], 4);
    const msgs = chatMessages(db, c.id);
    expect(msgs.map((m) => m.position)).toEqual([0, 1, 2]);
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(msgs[0]!.content).toBe('hi');
    expect(msgs[1]!.content).toEqual(assistant);
  });

  it('lists the most recently active chat first', () => {
    const a = createChat(db, 'a', 1);
    const b = createChat(db, 'b', 2);
    appendMessage(db, a.id, 'user', 'x', 10);
    expect(listChats(db).map((c) => c.id)).toEqual([a.id, b.id]);
  });

  it('deleting a chat removes its messages and proposals', () => {
    const c = createChat(db, 'a', 1);
    const m = appendMessage(db, c.id, 'assistant', [], 2);
    addProposal(db, { messageId: m.id, toolUseId: 't', payload: { name: 'x' } }, 3);
    deleteChat(db, c.id);
    expect(db.select().from(aiMessages).all()).toEqual([]);
    expect(db.select().from(aiProposals).all()).toEqual([]);
  });
});

describe('proposals', () => {
  it('stores a payload and tracks its status', () => {
    const c = createChat(db, 'a', 1);
    const m = appendMessage(db, c.id, 'assistant', [], 2);
    const p = addProposal(db, { messageId: m.id, toolUseId: 't1', payload: { name: 'Push' } }, 3);
    expect(chatProposals(db, c.id)).toMatchObject([{ id: p.id, status: 'pending', payload: { name: 'Push' }, routineId: null }]);
    setProposalStatus(db, p.id, 'saved', 'r1');
    expect(chatProposals(db, c.id)[0]).toMatchObject({ status: 'saved', routineId: 'r1' });
    expect(chatProposals(db, createChat(db, 'b', 5).id)).toEqual([]);
  });
});

describe('coach notes', () => {
  it('saves, replaces and reads a note, and deletes with the workout', () => {
    db.insert(workouts).values({ id: 'w1', name: 'W', startedAt: 1, finishedAt: 2, note: '', createdAt: 1, updatedAt: 1 } as never).run();
    expect(getCoachNote(db, 'w1')).toBeNull();
    saveCoachNote(db, 'w1', 'Nice', 5);
    saveCoachNote(db, 'w1', 'Better', 6);
    expect(getCoachNote(db, 'w1')).toBe('Better');
    db.delete(workouts).where(eq(workouts.id, 'w1')).run();
    expect(getCoachNote(db, 'w1')).toBeNull();
  });
});
