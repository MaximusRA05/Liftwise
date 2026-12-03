import { create } from 'zustand';
import type { Db } from '../db/client';
import { getActiveWorkout, startWorkout, startWorkoutFromRoutine, type Workout } from '../db/repos/workouts';
import type { Focus } from '../domain/supersetFlow';

interface WorkoutState {
  workout: Workout | null;
  focus: Focus | null;
  load(db: Db): void;
  start(db: Db, from: { name?: string }): void;
  /** Starts a workout from a routine. Refused (throws) while another workout is active. */
  startFromRoutine(db: Db, routineId: string): void;
  /** Runs a repo call, then reloads the active workout from SQLite. Returns the call's result. */
  act<T>(db: Db, fn: (db: Db) => T): T;
  setFocus(f: Focus | null): void;
}

/** The workout itself lives in SQLite. The store only caches the active workout and holds focus. */
export const useWorkout = create<WorkoutState>()((set, get) => ({
  workout: null,
  focus: null,
  load: (db) => set({ workout: getActiveWorkout(db) }),
  start: (db, from) => {
    startWorkout(db, from, Date.now());
    get().load(db);
  },
  startFromRoutine: (db, routineId) => {
    startWorkoutFromRoutine(db, routineId, Date.now());
    get().load(db);
  },
  act: (db, fn) => {
    const result = fn(db);
    get().load(db);
    return result;
  },
  setFocus: (f) => set({ focus: f }),
}));
