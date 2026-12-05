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

  // The sync in flight, and whether another was asked for meanwhile.
  let inFlight: Promise<void> | null = null;
  let again = false;
  // Account changes wait for a running sync (ignoring its errors) so it cannot write state for the wrong user.
  const settle = async () => {
    if (inFlight) await inFlight.catch(() => {});
  };

  const enter = async (
    db: Db,
    run: () => Promise<{ token: string; user: api.ApiUser }>,
  ): Promise<void> => {
    set({ busy: true, lastError: null });
    try {
      const { token, user } = await run();
      await settle();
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
      await settle();
      const token = await loadToken().catch(() => null);
      try {
        if (token) await api.signOut(token);
      } catch {
        // Offline: still sign out on this phone.
      }
      await clearToken().catch(() => {});
      signedOut();
    },

    deleteAccount: async (db) => {
      set({ busy: true, lastError: null });
      try {
        const token = await loadToken();
        if (!token) return signedOut();
        await settle();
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
      if (get().status !== 'signedIn') return;
      if (inFlight) {
        again = true;
        return inFlight;
      }
      // The live workout store is the only in-memory copy; a pull must not change data under it.
      if (useWorkout.getState().workout !== null) return;
      const run = (async () => {
        do {
          again = false;
          await syncOnce(db);
        } while (again && get().status === 'signedIn');
      })();
      inFlight = run;
      try {
        await run;
      } finally {
        inFlight = null;
      }
    },
  };

  async function syncOnce(db: Db): Promise<void> {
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
      const { skipped } = await runSync(db, (req) => api.postSync(token, req));
      // Pulled rows may have changed what the history screens show; the active-workout store is untouched.
      set({
        syncing: false,
        lastSyncAt: Date.now(),
        lastError: skipped > 0 ? `${skipped} ${skipped === 1 ? 'item' : 'items'} couldn't sync` : null,
      });
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) {
        await clearToken().catch(() => {});
        signedOut('Session expired. Sign in again.');
      } else {
        set({ syncing: false, lastError: message(e) });
      }
    }
  }
});
