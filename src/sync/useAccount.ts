import { create } from 'zustand';
import type { Db } from '../db/client';
import { useWorkout } from '../workout/store';
import * as api from './api';
import { runSync } from './engine';
import { adoptUser } from './state';
import { clearToken, loadToken, saveToken } from './token';

export type AccountStatus = 'loading' | 'signedOut' | 'signedIn';

interface AccountState {
  status: AccountStatus;
  user: { id: string; email: string } | null;
  syncing: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
  /** Set while sign-in, sign-up or delete is running. */
  busy: boolean;
  restore(db: Db): Promise<void>;
  signIn(db: Db, email: string, password: string): Promise<void>;
  signUp(db: Db, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(db: Db): Promise<void>;
  syncNow(db: Db): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export const useAccount = create<AccountState>()((set, get) => {
  const signedOut = (lastError: string | null = null) =>
    set({ status: 'signedOut', user: null, syncing: false, lastError, lastSyncAt: null });

  const enter = async (
    db: Db,
    run: () => Promise<{ token: string; user: api.ApiUser }>,
  ): Promise<void> => {
    set({ busy: true, lastError: null });
    try {
      const { token, user } = await run();
      await saveToken(token);
      adoptUser(db, user.id);
      set({ status: 'signedIn', user: { id: user.id, email: user.email }, busy: false });
      void get().syncNow(db);
    } catch (e) {
      set({ busy: false, lastError: message(e) });
    }
  };

  return {
    status: 'loading',
    user: null,
    syncing: false,
    lastSyncAt: null,
    lastError: null,
    busy: false,

    restore: async (db) => {
      try {
        const token = await loadToken();
        if (!token) return signedOut();
        try {
          const me = await api.getMe(token);
          set({ status: 'signedIn', user: { id: me.id, email: me.email } });
          adoptUser(db, me.id);
        } catch (e) {
          if (e instanceof api.ApiError && e.status === 401) {
            await clearToken();
            return signedOut();
          }
          // Offline at launch: stay signed in. The user id is unknown until the next successful call.
          const prev = get().user;
          set({ status: 'signedIn', user: prev ?? { id: '', email: '' }, lastError: message(e) });
        }
      } catch (e) {
        signedOut(message(e));
      }
    },

    signIn: (db, email, password) => enter(db, () => api.signIn(email.trim(), password)),
    signUp: (db, email, password) => enter(db, () => api.signUp(email.trim(), password)),

    signOut: async () => {
      const token = await loadToken().catch(() => null);
      if (token) await api.signOut(token);
      await clearToken().catch(() => {});
      signedOut();
    },

    deleteAccount: async (db) => {
      set({ busy: true, lastError: null });
      try {
        const token = await loadToken();
        if (!token) return signedOut();
        await api.deleteAccount(token);
        await clearToken();
        // The cloud copy is gone, so the next account must receive everything from this phone.
        adoptUser(db, '');
        set({ busy: false });
        signedOut();
      } catch (e) {
        set({ busy: false, lastError: message(e) });
      }
    },

    syncNow: async (db) => {
      const { status, syncing } = get();
      if (status !== 'signedIn' || syncing) return;
      // The live workout store is the only in-memory copy; a pull must not change data under it.
      if (useWorkout.getState().workout !== null) return;
      set({ syncing: true });
      try {
        const token = await loadToken();
        if (!token) return signedOut();
        let user = get().user;
        if (!user || !user.id) {
          const me = await api.getMe(token);
          user = { id: me.id, email: me.email };
          adoptUser(db, me.id);
          set({ user });
        }
        await runSync(db, (req) => api.postSync(token, req));
        // Pulled rows may have changed what the history screens show; the active-workout store is untouched.
        set({ syncing: false, lastSyncAt: Date.now(), lastError: null });
      } catch (e) {
        if (e instanceof api.ApiError && e.status === 401) {
          await clearToken().catch(() => {});
          signedOut('Session expired. Sign in again.');
        } else {
          set({ syncing: false, lastError: message(e) });
        }
      }
    },
  };
});
