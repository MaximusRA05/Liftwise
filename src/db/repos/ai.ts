import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import type { Db } from '../client';
import { aiChats, aiMessages, aiProposals, coachNotes } from '../schema';

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

/** `content` is the API content (a string or a list of blocks), exactly as it was sent or received. */
export interface ChatMessage {
  id: string;
  chatId: string;
  position: number;
  role: 'user' | 'assistant';
  content: unknown;
  createdAt: number;
}

export type ProposalStatus = 'pending' | 'saved' | 'dismissed';

export interface StoredProposal {
  id: string;
  messageId: string;
  toolUseId: string;
  payload: unknown;
  status: ProposalStatus;
  routineId: string | null;
  createdAt: number;
}

const TITLE_LEN = 40;

export function createChat(db: Db, firstText: string, now: number): Chat {
  const title = firstText.trim().replace(/\s+/g, ' ').slice(0, TITLE_LEN).trim() || 'New chat';
  const chat = { id: randomUUID(), title, createdAt: now, updatedAt: now };
  db.insert(aiChats).values(chat).run();
  return chat;
}

/** Most recently active first. */
export function listChats(db: Db): Chat[] {
  return db.select().from(aiChats).orderBy(desc(aiChats.updatedAt), desc(aiChats.id)).all();
}

/** Deletes the chat, its messages and their proposals (cascade). */
export function deleteChat(db: Db, id: string): void {
  db.delete(aiChats).where(eq(aiChats.id, id)).run();
}

/** Adds at the end. Never edits earlier messages. */
export function appendMessage(db: Db, chatId: string, role: 'user' | 'assistant', content: unknown, now: number): ChatMessage {
  return db.transaction((tx) => {
    const last = tx
      .select({ max: sql<number | null>`max(${aiMessages.position})` })
      .from(aiMessages)
      .where(eq(aiMessages.chatId, chatId))
      .get();
    const message = {
      id: randomUUID(),
      chatId,
      position: (last?.max ?? -1) + 1,
      role,
      content: JSON.stringify(content),
      createdAt: now,
    };
    tx.insert(aiMessages).values(message).run();
    tx.update(aiChats).set({ updatedAt: now }).where(eq(aiChats.id, chatId)).run();
    return { ...message, content };
  });
}

/** In conversation order. */
export function chatMessages(db: Db, chatId: string): ChatMessage[] {
  return db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.chatId, chatId))
    .orderBy(asc(aiMessages.position))
    .all()
    .map((m) => ({ ...m, content: JSON.parse(m.content) as unknown }));
}

export function addProposal(
  db: Db,
  p: { messageId: string; toolUseId: string; payload: unknown },
  now: number,
): StoredProposal {
  const row = {
    id: randomUUID(),
    messageId: p.messageId,
    toolUseId: p.toolUseId,
    payload: JSON.stringify(p.payload),
    status: 'pending' as const,
    routineId: null,
    createdAt: now,
  };
  db.insert(aiProposals).values(row).run();
  return { ...row, payload: p.payload };
}

export function setProposalStatus(db: Db, id: string, status: ProposalStatus, routineId: string | null = null): void {
  db.update(aiProposals).set({ status, routineId }).where(eq(aiProposals.id, id)).run();
}

/** Every proposal in the chat, oldest first. */
export function chatProposals(db: Db, chatId: string): StoredProposal[] {
  const ids = db.select({ id: aiMessages.id }).from(aiMessages).where(eq(aiMessages.chatId, chatId)).all();
  if (ids.length === 0) return [];
  return db
    .select()
    .from(aiProposals)
    .where(
      inArray(
        aiProposals.messageId,
        ids.map((r) => r.id),
      ),
    )
    .orderBy(asc(aiProposals.createdAt), asc(aiProposals.id))
    .all()
    .map((p) => ({ ...p, payload: JSON.parse(p.payload) as unknown }));
}

export function getCoachNote(db: Db, workoutId: string): string | null {
  return db.select().from(coachNotes).where(eq(coachNotes.workoutId, workoutId)).get()?.text ?? null;
}

/** One note per workout; a second save replaces the first. */
export function saveCoachNote(db: Db, workoutId: string, text: string, now: number): void {
  db.insert(coachNotes)
    .values({ workoutId, text, createdAt: now })
    .onConflictDoUpdate({ target: coachNotes.workoutId, set: { text, createdAt: now } })
    .run();
}
