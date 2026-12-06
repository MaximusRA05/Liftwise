import { create } from 'zustand';
import type { Db } from '../db/client';
import { coachErrorText } from '../domain/aiTools';
import * as api from '../sync/api';
import { loadToken } from '../sync/token';
import { runLoop, saveUserMessage, type Transport, type TurnOutcome } from './agent';

/** The real transport: the signed-in user's token, one POST per turn. */
export const serverTransport: Transport = async (body) => {
  const token = await loadToken();
  if (!token) throw new api.ApiError('Sign in to use the coach.', 401);
  return api.aiTurn(token, body);
};

interface CoachState {
  /** The chat a request is running for. One request at a time. */
  sendingChatId: string | null;
  /** The last failure per chat, as text for the screen. Cleared on the next send or retry. */
  errors: Record<string, string>;
  /** Bumped whenever the stored messages change, so the open chat reloads. */
  version: number;
  /** Saves the question (reporting its chat id through `onSaved`, so a new chat can open), then asks. */
  send(db: Db, chatId: string | null, text: string, onSaved?: (chatId: string) => void): Promise<void>;
  retry(db: Db, chatId: string): Promise<void>;
}

export const useCoach = create<CoachState>()((set, get) => {
  const bump = () => set((s) => ({ version: s.version + 1 }));

  const run = async (db: Db, chatId: string) => {
    set((s) => ({ sendingChatId: chatId, errors: { ...s.errors, [chatId]: '' } }));
    let outcome: TurnOutcome;
    try {
      outcome = await runLoop(db, chatId, serverTransport, Date.now, bump);
    } catch (e) {
      // A local failure (saving the reply, running a tool) must not leave the chat silently stuck.
      console.error('[coach]', e);
      outcome = { status: 'error', error: e instanceof Error ? e.message : String(e) };
    } finally {
      set({ sendingChatId: null });
    }
    if (outcome.status === 'error') {
      const code = outcome.code;
      set((s) => ({ errors: { ...s.errors, [chatId]: coachErrorText(code, outcome.error) } }));
    }
    bump();
  };

  return {
    sendingChatId: null,
    errors: {},
    version: 0,
    send: async (db, chatId, text, onSaved) => {
      if (get().sendingChatId) return;
      const id = saveUserMessage(db, chatId, text);
      onSaved?.(id);
      bump();
      await run(db, id);
    },
    retry: async (db, chatId) => {
      if (get().sendingChatId) return;
      await run(db, chatId);
    },
  };
});
