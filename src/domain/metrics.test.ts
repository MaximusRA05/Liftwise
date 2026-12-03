import { EMPTY_SET } from './types';
import { e1rm, setVolumeKg, pace } from './metrics';

describe('metrics', () => {
  test('epley', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 2);
  });
  test('no volume for bodyweight', () =>
    expect(setVolumeKg('bodyweight_reps', { ...EMPTY_SET, reps: 10 })).toBe(0));
  test('volume', () =>
    expect(setVolumeKg('weight_reps', { ...EMPTY_SET, kg: 80, reps: 8 })).toBe(640));
  test('volume is 0 when kg or reps missing', () =>
    expect(setVolumeKg('weight_reps', { ...EMPTY_SET, reps: 8 })).toBe(0));
  test('pace is sec per meter', () =>
    expect(pace({ ...EMPTY_SET, distanceM: 1000, durationSec: 300 })).toBeCloseTo(0.3, 10));
  test('pace null when duration or distance is zero or negative', () => {
    expect(pace({ ...EMPTY_SET, distanceM: 1000, durationSec: 0 })).toBeNull();
    expect(pace({ ...EMPTY_SET, distanceM: 0, durationSec: 300 })).toBeNull();
    expect(pace({ ...EMPTY_SET, distanceM: 1000, durationSec: -5 })).toBeNull();
    expect(pace({ ...EMPTY_SET, distanceM: -1000, durationSec: 300 })).toBeNull();
  });
  test('pace null when distance or time missing', () => {
    expect(pace(EMPTY_SET)).toBeNull();
    expect(pace({ ...EMPTY_SET, distanceM: 1000 })).toBeNull();
    expect(pace({ ...EMPTY_SET, durationSec: 300 })).toBeNull();
  });
});
