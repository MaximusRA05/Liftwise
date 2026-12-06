import type { Db } from '../db/client';
import { appendMessage, chatMessages, createChat } from '../db/repos/ai';
import { runTool } from './tools';
import type { AiMode, AiTurnResponse } from '../sync/api';

export const MAX_TOOL_ROUNDS = 8;
export const REFUSAL_TEXT = "The coach can't help with that one.";
export const STEP_CAP_TEXT = 'Stopped after 8 steps.';

/** Sends the whole conversation to the server and returns its answer. Throws when the server can't be reached. */
export type Transport = (body: { mode: AiMode; messages: { role: string; content: unknown }[] }) => Promise<AiTurnResponse>;

export type TurnOutcome =
  | { status: 'done' }
  | { status: 'refusal' }
  | { status: 'step_cap' }
  /** The history is untouched; the last user message is still saved, so the turn can be retried. */
  | { status: 'error'; error: string; /** HTTP status, 0 when the server can't be reached. */ code?: number };

type Block = { type: string; id?: string; name?: string; input?: unknown };

export function localDay(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Today's date goes in the first user message, so the system prompt stays static and cacheable. */
export function firstMessageText(userText: string, today: string): string {
  return `Today is ${today}.\n\n${userText}`;
}

/**
 * Saves the user's message (starting the chat when `chatId` is null), then runs the loop.
 * Returns the chat id so the screen can open it even when the turn fails.
 */
export async function sendTurn(
  db: Db,
  chatId: string | null,
  userText: string,
  transport: Transport,
  now: () => number = Date.now,
  today = localDay(now()),
  onChange?: () => void,
): Promise<{ chatId: string; outcome: TurnOutcome }> {
  const id = saveUserMessage(db, chatId, userText, now, today);
  onChange?.();
  return { chatId: id, outcome: await runLoop(db, id, transport, now, onChange) };
}

/** Saves the user's message first, so it survives a failed request. Returns the chat id. */
export function saveUserMessage(db: Db, chatId: string | null, userText: string, now: () => number = Date.now, today = localDay(now())): string {
  const text = userText.trim();
  if (!chatId) {
    const id = createChat(db, text, now()).id;
    appendMessage(db, id, 'user', firstMessageText(text, today), now());
    return id;
  }
  appendMessage(db, chatId, 'user', text, now());
  return chatId;
}

/** Continues a chat whose last message is a user message (after a failed send). Adds nothing to the history first. */
export async function runLoop(
  db: Db,
  chatId: string,
  transport: Transport,
  now: () => number = Date.now,
  onChange?: () => void,
): Promise<TurnOutcome> {
  let rounds = 0;
  for (;;) {
    const history = chatMessages(db, chatId);
    let res: AiTurnResponse;
    try {
      res = await transport({ mode: 'chat', messages: history.map((m) => ({ role: m.role, content: m.content })) });
    } catch (e) {
      const code = (e as { status?: unknown }).status;
      return {
        status: 'error',
        error: e instanceof Error ? e.message : 'Could not reach the coach.',
        ...(typeof code === 'number' ? { code } : {}),
      };
    }
    if (res.refusal) {
      appendMessage(db, chatId, 'assistant', [{ type: 'text', text: REFUSAL_TEXT }], now());
      onChange?.();
      return { status: 'refusal' };
    }
    const assistant = appendMessage(db, chatId, 'assistant', res.content, now());
    onChange?.();
    if (res.stop_reason !== 'tool_use') return { status: 'done' };

    // Every tool_use in the message is answered in ONE user message.
    const uses = (res.content as Block[]).filter((b) => b.type === 'tool_use');
    const results = uses.map((u) => {
      const r = runTool(u.name ?? '', u.input, { db, now: now(), messageId: assistant.id, toolUseId: u.id ?? '' });
      return { type: 'tool_result', tool_use_id: u.id, content: r.content, ...(r.isError ? { is_error: true } : {}) };
    });
    appendMessage(db, chatId, 'user', results, now());
    onChange?.();
    rounds += 1;
    if (rounds >= MAX_TOOL_ROUNDS) {
      appendMessage(db, chatId, 'assistant', [{ type: 'text', text: STEP_CAP_TEXT }], now());
      onChange?.();
      return { status: 'step_cap' };
    }
  }
}
