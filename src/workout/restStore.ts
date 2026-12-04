import { create } from 'zustand';
import type { Db } from '../db/client';
import { getActiveRest, setActiveRest } from '../db/repos/settings';
import { adjustRest, keepRestOnHydrate } from '../domain/restTimer';
import { cancelRestDone, scheduleRestDone } from './notifications';

interface RestState {
  /** Epoch ms when the rest ends, or null when no rest is running. */
  endsAt: number | null;
  /** Length the rest was started with, in seconds. Drives the dial's tick scale. */
  totalSec: number;
  /** Text for the notification body, e.g. "Bench Press 82.5 kg × 8". Null means just "Rest over". */
  nextLabel: string | null;
  /** Id of the scheduled "rest over" notification, if one was scheduled. */
  notificationId: string | null;
  /** Restores the persisted rest. A done rest is kept (as GO) for 15 min; with no active workout it is cleared. */
  hydrate(db: Db, now: number, workoutActive: boolean): void;
  start(db: Db, sec: number, now: number, nextLabel?: string | null): void;
  /** Adds (or removes) seconds. An expired rest is adjusted from now. */
  adjust(db: Db, deltaSec: number, now: number): void;
  skip(db: Db): void;
  /** Dismisses a done rest. Its notification has already fired, so nothing is cancelled. */
  acknowledge(db: Db): void;
}

const EMPTY = { endsAt: null, totalSec: 0, nextLabel: null, notificationId: null } as const;

/** The rest timer. Its state lives in the settings table (key `activeRest`), so it survives a kill. */
export const useRest = create<RestState>()((set, get) => {
  const persist = (db: Db) => {
    const s = get();
    const row =
      s.endsAt === null
        ? null
        : { endsAt: s.endsAt, totalSec: s.totalSec, nextLabel: s.nextLabel, notificationId: s.notificationId };
    setActiveRest(db, row, Date.now());
  };

  /** Cancels the previous notification and schedules one for the current end time. */
  const reschedule = (db: Db, previousId: string | null, now: number) => {
    if (previousId) void cancelRestDone(previousId);
    const { endsAt, nextLabel } = get();
    if (endsAt === null) return;
    void scheduleRestDone(endsAt, nextLabel, now).then((id) => {
      if (id === null) return;
      // The rest changed or ended while scheduling. The notification is stale, so drop it.
      if (get().endsAt !== endsAt) {
        void cancelRestDone(id);
        return;
      }
      set({ notificationId: id });
      persist(db);
    });
  };

  return {
    ...EMPTY,

    hydrate: (db, now, workoutActive) => {
      const row = getActiveRest(db);
      if (!row || !keepRestOnHydrate(row.endsAt, now, workoutActive)) {
        if (row) {
          if (row.notificationId) void cancelRestDone(row.notificationId);
          setActiveRest(db, null, now);
        }
        set({ ...EMPTY });
        return;
      }
      set({
        endsAt: row.endsAt,
        totalSec: row.totalSec,
        nextLabel: row.nextLabel,
        notificationId: row.notificationId,
      });
    },

    start: (db, sec, now, nextLabel = null) => {
      if (sec <= 0) return;
      const previousId = get().notificationId;
      set({ endsAt: now + sec * 1000, totalSec: sec, nextLabel, notificationId: null });
      persist(db);
      reschedule(db, previousId, now);
    },

    adjust: (db, deltaSec, now) => {
      const { endsAt } = get();
      if (endsAt === null) return;
      const previousId = get().notificationId;
      set({ endsAt: adjustRest(endsAt, now, deltaSec), notificationId: null });
      persist(db);
      reschedule(db, previousId, now);
    },

    skip: (db) => {
      const { notificationId } = get();
      if (notificationId) void cancelRestDone(notificationId);
      set({ ...EMPTY });
      persist(db);
    },

    acknowledge: (db) => {
      set({ ...EMPTY });
      persist(db);
    },
  };
});
