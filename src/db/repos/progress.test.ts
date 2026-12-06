import { createTestDb } from '../testDb';
import { seedExercises } from '../seed';
import type { Db } from '../client';
import { addExercise, addSet, completeSet, finishWorkout, startWorkout, updateSet, type WSet } from './workouts';
import {
  bestPoint,
  displaySeries,
  exerciseSeries,
  exerciseStats,
  exercisesDone,
  lastTopSets,
  recentExercises,
  metricsFor,
  weeklySummary,
} from './progress';
import type { SetType } from '../../domain/types';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));

const BENCH = 'ds-0025';
const ASSISTED = 'ds-0017';
const PULL_UP = 'ds-0652';
const RUN = 'ds-0685';

function freshDb(): Db {
  const db = createTestDb();
  seedExercises(db);
  return db;
}

interface Patch {
  kg?: number;
  reps?: number;
  durationSec?: number;
  distanceM?: number;
  setType?: SetType;
  /** Defaults to true. An uncompleted set is dropped when the workout finishes. */
  completed?: boolean;
}

/**
 * Logs one finished workout with one exercise and the given sets, in order. Every value is
 * written explicitly, so no prefilled value from an earlier session leaks into a set.
 */
function finishedWorkout(db: Db, startedAt: number, exerciseId: string, sets: Patch[]): string {
  const w = startWorkout(db, {}, startedAt);
  const we = addExercise(db, w.id, exerciseId);
  const ids: string[] = we.sets.map((s: WSet) => s.id);
  while (ids.length < sets.length) ids.push(addSet(db, we.id).id);
  sets.forEach((p, i) => {
    updateSet(db, ids[i], {
      kg: p.kg ?? null,
      reps: p.reps ?? null,
      durationSec: p.durationSec ?? null,
      distanceM: p.distanceM ?? null,
      setType: p.setType ?? 'normal',
    });
    if (p.completed !== false) completeSet(db, ids[i], startedAt + 1000 + i);
  });
  finishWorkout(db, w.id, startedAt + 60_000);
  return w.id;
}

const at = (y: number, mo: number, d: number, h = 10, min = 0) => new Date(y, mo, d, h, min).getTime();

describe('metricsFor', () => {
  test('lists the metrics each exercise type reports', () => {
    expect(metricsFor('weight_reps')).toEqual(['best', 'e1rm', 'volume']);
    expect(metricsFor('bodyweight_reps')).toEqual(['reps']);
    expect(metricsFor('weighted_bodyweight')).toEqual(['best', 'reps', 'volume']);
    expect(metricsFor('assisted_bodyweight')).toEqual(['best', 'reps']);
    expect(metricsFor('duration')).toEqual(['duration']);
    expect(metricsFor('distance_time')).toEqual(['distance', 'pace']);
  });
});

describe('exerciseSeries', () => {
  test('e1rm series picks the best set per workout', () => {
    const db = freshDb();
    const t1 = at(2026, 10, 2);
    const t2 = at(2026, 10, 9);
    finishedWorkout(db, t1, BENCH, [
      { kg: 80, reps: 8 }, // Epley 101.33
      { kg: 100, reps: 3 }, // Epley 110, the best set
    ]);
    finishedWorkout(db, t2, BENCH, [{ kg: 60, reps: 10 }]); // Epley 80

    const series = exerciseSeries(db, BENCH, 'e1rm');

    expect(series.map((p) => p.t)).toEqual([t1, t2]);
    expect(series[0].v).toBeCloseTo(110, 6);
    expect(series[1].v).toBeCloseTo(80, 6);
  });

  test('assisted best is the minimum assistance, skipping warm-ups', () => {
    const db = freshDb();
    const t1 = at(2026, 10, 2);
    const t2 = at(2026, 10, 9);
    finishedWorkout(db, t1, ASSISTED, [
      { kg: 0, reps: 3, setType: 'warmup' }, // a warm-up never counts
      { kg: 40, reps: 5 },
      { kg: 30, reps: 5 },
    ]);
    finishedWorkout(db, t2, ASSISTED, [{ kg: 20, reps: 6 }]);

    expect(exerciseSeries(db, ASSISTED, 'best')).toEqual([
      { t: t1, v: 30 },
      { t: t2, v: 20 },
    ]);
  });

  test('one point per finished workout, ascending, ignoring the active workout', () => {
    const db = freshDb();
    const t1 = at(2026, 10, 9);
    const t2 = at(2026, 10, 2); // logged later but started earlier, so it sorts first
    finishedWorkout(db, t1, BENCH, [{ kg: 90, reps: 5 }]);
    finishedWorkout(db, t2, BENCH, [{ kg: 85, reps: 5 }]);
    // An active workout with a completed set must not appear.
    const active = startWorkout(db, {}, at(2026, 11, 1));
    const we = addExercise(db, active.id, BENCH);
    completeSet(db, we.sets[0].id, at(2026, 11, 1, 10, 5));
    updateSet(db, we.sets[0].id, { kg: 200, reps: 1 });

    expect(exerciseSeries(db, BENCH, 'best')).toEqual([
      { t: t2, v: 85 },
      { t: t1, v: 90 },
    ]);
  });

  test('pace is the fastest seconds per km and workouts without a pace are left out', () => {
    const db = freshDb();
    const t1 = at(2026, 10, 2);
    const t2 = at(2026, 10, 9);
    // 5000 m in 1500 s is 0.3 s per metre, which is 300 s per km.
    finishedWorkout(db, t1, RUN, [
      { distanceM: 5000, durationSec: 1500 },
      { distanceM: 1000, durationSec: 400 },
    ]);
    // No distance, so no pace.
    finishedWorkout(db, t2, RUN, [{ durationSec: 600 }]);

    expect(exerciseSeries(db, RUN, 'pace')).toEqual([{ t: t1, v: 300 }]);
  });
});

describe('weeklySummary', () => {
  // Thursday 2026-12-03. The current week starts Monday 2026-11-30.
  const now = at(2026, 11, 3, 12);

  test('returns 12 Monday-based weeks, oldest first, zero-filled, with per-type volume', () => {
    const db = freshDb();
    // Current week: a bench set (100 kg x 5 = 500 kg volume), and a pull-up (bodyweight, no volume).
    finishedWorkout(db, at(2026, 10, 30, 10), BENCH, [{ kg: 100, reps: 5 }]);
    finishedWorkout(db, at(2026, 10, 30, 12), PULL_UP, [{ reps: 10 }]);
    // Previous week, late on Sunday. Its warm-up is excluded from volume.
    finishedWorkout(db, at(2026, 10, 29, 23, 30), BENCH, [
      { kg: 60, reps: 5 },
      { kg: 200, reps: 1, setType: 'warmup' },
    ]);
    // Just before the 12-week window, which starts Monday 2026-09-14.
    finishedWorkout(db, at(2026, 8, 13, 23), BENCH, [{ kg: 100, reps: 5 }]);
    // Active, so excluded.
    startWorkout(db, {}, at(2026, 11, 1, 9));

    const weeks = weeklySummary(db, 12, now);

    expect(weeks).toHaveLength(12);
    expect(weeks[11]).toEqual({ weekStart: at(2026, 10, 30, 0), workouts: 2, volumeKg: 500 });
    expect(weeks[10]).toEqual({ weekStart: at(2026, 10, 23, 0), workouts: 1, volumeKg: 300 });
    expect(weeks[0]).toEqual({ weekStart: at(2026, 8, 14, 0), workouts: 0, volumeKg: 0 });
    for (const w of weeks.slice(0, 10)) {
      expect(w).toMatchObject({ workouts: 0, volumeKg: 0 });
    }
    for (const w of weeks) {
      const d = new Date(w.weekStart);
      expect(d.getDay()).toBe(1);
      expect(d.getHours()).toBe(0);
      expect(d.getMinutes()).toBe(0);
    }
  });
});

describe('displaySeries (kg and lb conversion)', () => {
  test('kg leaves stored values alone', () => {
    expect(displaySeries('best', [{ t: 1, v: 100 }], 'kg')).toEqual([{ t: 1, v: 100 }]);
  });

  test('lb converts weight, volume, distance and pace', () => {
    expect(displaySeries('best', [{ t: 1, v: 100 }], 'lb')[0].v).toBeCloseTo(220.462, 2);
    expect(displaySeries('volume', [{ t: 1, v: 500 }], 'lb')[0].v).toBeCloseTo(1102.31, 1);
    // Distance is stored in metres. 1609.344 m is one mile.
    expect(displaySeries('distance', [{ t: 1, v: 1609.344 }], 'lb')[0].v).toBeCloseTo(1, 6);
    expect(displaySeries('distance', [{ t: 1, v: 1500 }], 'kg')[0].v).toBeCloseTo(1.5, 6);
    // Pace is stored in seconds per km. 300 s/km is 482.8 s/mi.
    expect(displaySeries('pace', [{ t: 1, v: 300 }], 'lb')[0].v).toBeCloseTo(482.8032, 3);
  });
});

describe('records', () => {
  test('bestPoint takes the maximum, or the minimum for pace and assisted best', () => {
    const series = [
      { t: 1, v: 90 },
      { t: 2, v: 100 },
      { t: 3, v: 100 },
    ];
    expect(bestPoint('best', 'weight_reps', series)).toEqual({ t: 2, v: 100 }); // first achieved on a tie
    expect(bestPoint('pace', 'distance_time', [{ t: 1, v: 300 }, { t: 2, v: 280 }])).toEqual({ t: 2, v: 280 });
    expect(bestPoint('best', 'assisted_bodyweight', [{ t: 1, v: 30 }, { t: 2, v: 20 }])).toEqual({ t: 2, v: 20 });
    expect(bestPoint('best', 'weight_reps', [])).toBeNull();
  });
});

describe('exercisesDone', () => {
  test('lists exercises with a completed working set, most recent first', () => {
    const db = freshDb();
    finishedWorkout(db, at(2026, 10, 2), BENCH, [{ kg: 80, reps: 5 }]);
    finishedWorkout(db, at(2026, 10, 9), PULL_UP, [{ reps: 8 }]);
    finishedWorkout(db, at(2026, 10, 16), BENCH, [{ kg: 82, reps: 5 }]);

    expect(exercisesDone(db).map((e) => e.id)).toEqual([BENCH, PULL_UP]);
  });
});

describe('picker helpers', () => {
  test('recentExercises: most recent first, finished workouts only, capped', () => {
    const db = freshDb();
    finishedWorkout(db, 1_000_000, BENCH, [{ kg: 80, reps: 8 }]);
    finishedWorkout(db, 2_000_000, PULL_UP, [{ reps: 10 }]);
    finishedWorkout(db, 3_000_000, BENCH, [{ kg: 82.5, reps: 5 }]);
    finishedWorkout(db, 4_000_000, RUN, [{ setType: 'warmup', distanceM: 1000 }]);
    // An open workout does not count.
    const open = startWorkout(db, {}, 5_000_000);
    const we = addExercise(db, open.id, ASSISTED);
    completeSet(db, we.sets[0].id, 5_000_100);

    expect(recentExercises(db).map((e) => e.id)).toEqual([BENCH, PULL_UP]);
    expect(recentExercises(db, 1).map((e) => e.id)).toEqual([BENCH]);
    expect(recentExercises(db)[0]).toMatchObject({ name: 'Barbell Bench Press', muscle: 'chest' });
  });

  test('recentExercises is empty with no history', () => {
    expect(recentExercises(freshDb())).toEqual([]);
  });

  test('lastTopSets: top set of the latest finished session, per exercise', () => {
    const db = freshDb();
    finishedWorkout(db, 1_000_000, BENCH, [{ kg: 100, reps: 3 }]);
    finishedWorkout(db, 2_000_000, BENCH, [
      { kg: 60, reps: 10, setType: 'warmup' },
      { kg: 80, reps: 8 },
      { kg: 85, reps: 5 },
      { kg: 90, reps: 2, completed: false },
    ]);
    finishedWorkout(db, 3_000_000, PULL_UP, [{ reps: 8 }, { reps: 11 }]);

    const top = lastTopSets(db);
    expect(top.get(BENCH)).toMatchObject({ kg: 85, reps: 5 });
    expect(top.get(PULL_UP)).toMatchObject({ reps: 11 });
    expect(top.has(RUN)).toBe(false);
  });
});

describe('exerciseStats', () => {
  test('never done: no last, no best, zero times', () => {
    expect(exerciseStats(freshDb(), BENCH, 'kg')).toEqual({ last: null, best: null, times: 0 });
  });

  test('last session top set, best heaviest in display units, and the session count', () => {
    const db = freshDb();
    finishedWorkout(db, at(2026, 0, 5), BENCH, [{ kg: 100, reps: 5 }]);
    finishedWorkout(db, at(2026, 0, 12), BENCH, [{ kg: 80, reps: 8 }, { kg: 60, reps: 10, setType: 'warmup' }]);
    const stats = exerciseStats(db, BENCH, 'kg');
    expect(stats.times).toBe(2);
    expect(stats.last).toMatchObject({ kg: 80, reps: 8 });
    expect(stats.best).toEqual({ metric: 'best', value: 100 });
    expect(exerciseStats(db, BENCH, 'lb').best?.value).toBeCloseTo(220.46, 1);
  });

  test('unknown exercise is empty', () => {
    expect(exerciseStats(freshDb(), 'nope', 'kg')).toEqual({ last: null, best: null, times: 0 });
  });
});
