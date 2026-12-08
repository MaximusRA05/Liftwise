import { sameAsLastPatch } from './sameAsLast';
import { EMPTY_SET } from './types';

const set = (o: object) => ({ ...EMPTY_SET, setType: 'normal' as const, completed: false, ...o });

describe('sameAsLastPatch', () => {
  it('copies the nearest earlier completed set', () => {
    const sets = [set({ kg: 60, reps: 8, completed: true }), set({ kg: 70, reps: 6, completed: true }), set({})];
    expect(sameAsLastPatch(['kg', 'reps'], sets, 2, { ...EMPTY_SET, kg: 50, reps: 10 })).toEqual({ kg: 70, reps: 6 });
  });
  it('falls back to last session', () => {
    const sets = [set({ kg: 60, reps: 8 }), set({})];
    expect(sameAsLastPatch(['kg', 'reps'], sets, 1, { ...EMPTY_SET, kg: 50, reps: 10 })).toEqual({ kg: 50, reps: 10 });
  });
  it('is empty with nothing to copy and never copies rpe', () => {
    expect(sameAsLastPatch(['kg', 'reps'], [set({})], 0, null)).toEqual({});
    const sets = [set({ reps: 5, rpe: 9, completed: true }), set({})];
    expect(sameAsLastPatch(['reps', 'rpe'], sets, 1, null)).toEqual({ reps: 5 });
  });
  it('does not mix warm-ups and working sets', () => {
    const sets = [set({ kg: 20, setType: 'warmup', completed: true }), set({})];
    expect(sameAsLastPatch(['kg'], sets, 1, { ...EMPTY_SET, kg: 60 })).toEqual({ kg: 60 });
  });
});
