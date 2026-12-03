import { EMPTY_SET, type SetValues } from './types';
import { EMPTY_BESTS, detectPrs, applyToBests, computePrsForHistory } from './records';
import { toKg } from './units';

const s = (kg: number, reps: number): SetValues => ({ ...EMPTY_SET, kg, reps });

describe('records (PR detection)', () => {
  test('first set is not a PR', () =>
    expect(detectPrs('weight_reps', s(80, 8), EMPTY_BESTS)).toEqual([]));

  test('heavier is heaviest + e1rm', () => {
    const b = applyToBests('weight_reps', s(80, 8), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(82.5, 8), b)).toEqual(
      expect.arrayContaining(['heaviest', 'e1rm', 'repsAtWeight']),
    );
  });

  test('equal value converted from lb is not a PR', () => {
    const b = applyToBests('weight_reps', s(toKg(225, 'lb'), 5), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(toKg(225, 'lb'), 5), b)).toEqual([]);
  });

  test('a 1e-9 kg difference is inside the epsilon and is not a PR', () => {
    const base = toKg(225, 'lb');
    const b = applyToBests('weight_reps', s(base, 5), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(base + 1e-9, 5), b)).toEqual([]);
  });

  test('more reps at the same weight is repsAtWeight, not heaviest', () => {
    const b = applyToBests('weight_reps', s(80, 8), EMPTY_BESTS);
    const kinds = detectPrs('weight_reps', s(80, 9), b);
    expect(kinds).toContain('repsAtWeight');
    expect(kinds).not.toContain('heaviest');
  });

  test('a weight with no stored entry counts as beaten for repsAtWeight', () => {
    const b = applyToBests('weight_reps', s(80, 8), EMPTY_BESTS);
    expect(detectPrs('weight_reps', s(60, 3), b)).toContain('repsAtWeight');
  });

  test('less assistance at same reps', () => {
    const b = applyToBests('assisted_bodyweight', s(30, 8), EMPTY_BESTS);
    expect(detectPrs('assisted_bodyweight', s(25, 8), b)).toContain('leastAssist');
  });

  test('more assistance at same reps is not leastAssist', () => {
    const b = applyToBests('assisted_bodyweight', s(30, 8), EMPTY_BESTS);
    expect(detectPrs('assisted_bodyweight', s(35, 8), b)).not.toContain('leastAssist');
  });

  test('faster pace', () => {
    const b = applyToBests('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 1500 }, EMPTY_BESTS);
    expect(detectPrs('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 1440 }, b)).toContain('fastestPace');
  });

  test('zero duration never produces a pace PR', () => {
    const b = applyToBests('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 1500 }, EMPTY_BESTS);
    expect(detectPrs('distance_time', { ...EMPTY_SET, distanceM: 5000, durationSec: 0 }, b)).not.toContain('fastestPace');
  });

  test('bodyweight reps: mostReps', () => {
    const b = applyToBests('bodyweight_reps', { ...EMPTY_SET, reps: 10 }, EMPTY_BESTS);
    expect(detectPrs('bodyweight_reps', { ...EMPTY_SET, reps: 11 }, b)).toEqual(['mostReps']);
  });

  test('duration: longestTime', () => {
    const b = applyToBests('duration', { ...EMPTY_SET, durationSec: 60 }, EMPTY_BESTS);
    expect(detectPrs('duration', { ...EMPTY_SET, durationSec: 75 }, b)).toEqual(['longestTime']);
  });

  test('applyToBests does not mutate its input', () => {
    const before = JSON.stringify(EMPTY_BESTS);
    applyToBests('weight_reps', s(80, 8), EMPTY_BESTS);
    expect(JSON.stringify(EMPTY_BESTS)).toBe(before);
  });

  test('history recompute', () =>
    expect(computePrsForHistory('weight_reps', [s(80, 8), s(85, 8), s(82.5, 8)])[1]).toContain('heaviest'));

  test('history returns one entry per set, first is empty', () => {
    const out = computePrsForHistory('weight_reps', [s(80, 8), s(85, 8)]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual([]);
  });
});
