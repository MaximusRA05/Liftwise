import { formatPrev, topSet } from './setDisplay';
import type { SetValues } from './types';

const set = (p: Partial<SetValues>): SetValues => ({ kg: null, reps: null, rpe: null, durationSec: null, distanceM: null, ...p });

describe('topSet', () => {
  test('heaviest weight wins, reps break ties', () => {
    const sets = [set({ kg: 80, reps: 8 }), set({ kg: 85, reps: 5 }), set({ kg: 85, reps: 6 }), set({ kg: 70, reps: 12 })];
    expect(topSet('weight_reps', sets)).toEqual(set({ kg: 85, reps: 6 }));
  });

  test('assisted bodyweight prefers the least assistance', () => {
    expect(topSet('assisted_bodyweight', [set({ kg: 30, reps: 8 }), set({ kg: 20, reps: 6 })])).toEqual(set({ kg: 20, reps: 6 }));
  });

  test('bodyweight reps, duration and distance', () => {
    expect(topSet('bodyweight_reps', [set({ reps: 10 }), set({ reps: 12 })])).toEqual(set({ reps: 12 }));
    expect(topSet('duration', [set({ durationSec: 60 }), set({ durationSec: 90 })])).toEqual(set({ durationSec: 90 }));
    expect(topSet('distance_time', [set({ distanceM: 5000, durationSec: 1500 }), set({ distanceM: 3000 })])).toEqual(
      set({ distanceM: 5000, durationSec: 1500 }),
    );
  });

  test('no sets gives null', () => {
    expect(topSet('weight_reps', [])).toBeNull();
  });

  test('formats as the LAST summary', () => {
    expect(formatPrev('weight_reps', 'kg', topSet('weight_reps', [set({ kg: 80, reps: 8 })]))).toBe('80 × 8');
  });
});
