import { dialScale, snap, valueFromDrag, ticksBetween } from './dialScale';

describe('dialScale', () => {
  test('kg scale', () => expect(dialScale('kg', 'kg')).toMatchObject({ step: 0.5, mid: 2.5, major: 5, labelEvery: 10, min: 0, max: 500 }));
  test('kg scale uses plate step when given', () => expect(dialScale('kg', 'kg', 1.25)).toMatchObject({ step: 1.25, decimals: 2 }));
  test('lb scale', () => expect(dialScale('kg', 'lb')).toMatchObject({ step: 1, mid: 5, major: 10, labelEvery: 20, min: 0, max: 1100 }));
  test('reps scale', () => expect(dialScale('reps', 'kg')).toMatchObject({ step: 1, mid: 5, major: 10, labelEvery: 10, min: 0, max: 100 }));
  test('rpe scale', () => expect(dialScale('rpe', 'kg')).toMatchObject({ step: 0.5, mid: 1, major: 1, labelEvery: 1, min: 6, max: 10 }));
  test('duration scale', () => expect(dialScale('durationSec', 'kg')).toMatchObject({ step: 5, mid: 15, major: 30, labelEvery: 60, min: 0, max: 7200 }));
  test('distance scale (km or mi)', () => {
    expect(dialScale('distanceM', 'kg')).toMatchObject({ step: 0.1, mid: 0.5, major: 1, labelEvery: 1, min: 0, max: 100 });
    expect(dialScale('distanceM', 'lb')).toMatchObject({ step: 0.1, mid: 0.5, major: 1, labelEvery: 1, min: 0, max: 100 });
  });

  test('rpe clamps 6..10', () => {
    const s = dialScale('rpe', 'kg');
    expect(snap(11, s)).toBe(10);
    expect(snap(5, s)).toBe(6);
    expect(snap(7.3, s)).toBe(7.5);
  });

  test('snap is float-safe on 0.5 steps', () => {
    expect(snap(80.4999999, dialScale('kg', 'kg'))).toBe(80.5);
    expect(snap(80.5000001, dialScale('kg', 'kg'))).toBe(80.5);
  });

  test('drag left increases', () => expect(valueFromDrag(80, -28, 14, dialScale('kg', 'kg'))).toBe(81));
  test('drag left by half a step lands on a clean 0.5', () => expect(valueFromDrag(80, -7, 14, dialScale('kg', 'kg'))).toBe(80.5));
  test('drag right decreases', () => expect(valueFromDrag(80, 14, 14, dialScale('kg', 'kg'))).toBe(79.5));
  test('drag is clamped to the scale', () => {
    expect(valueFromDrag(499, -1000, 14, dialScale('kg', 'kg'))).toBe(500);
    expect(valueFromDrag(1, 1000, 14, dialScale('kg', 'kg'))).toBe(0);
  });

  test('ticks crossed', () => expect(ticksBetween(80, 82.5, dialScale('kg', 'kg'))).toBe(5));
  test('ticks crossed is unsigned', () => expect(ticksBetween(82.5, 80, dialScale('kg', 'kg'))).toBe(5));
});
