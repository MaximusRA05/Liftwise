import { dialScale } from './dialScale';
import { rulerAdvance, rulerEligible, rulerGain, rulerStart, RULER_MAX_GAIN } from './rowRuler';

const reps = dialScale('reps', 'kg');

describe('rulerEligible', () => {
  it('needs a done set before and an open set itself', () => {
    const sets = [{ completed: true }, { completed: false }, { completed: false }];
    expect(rulerEligible(sets, 0)).toBe(false);
    expect(rulerEligible(sets, 1)).toBe(true);
    expect(rulerEligible(sets, 2)).toBe(false);
  });
  it('is off for a done set', () => {
    expect(rulerEligible([{ completed: true }, { completed: true }], 1)).toBe(false);
  });
});

describe('rulerGain', () => {
  it('is 1 when slow and capped when fast', () => {
    expect(rulerGain(100)).toBe(1);
    expect(rulerGain(-9000)).toBe(RULER_MAX_GAIN);
    expect(rulerGain(1400)).toBeGreaterThan(1);
  });
});

describe('rulerAdvance', () => {
  it('moves up to increase, one step per 10px at base speed', () => {
    expect(rulerAdvance(8, -10, 0, reps)).toBeCloseTo(9);
    expect(rulerAdvance(8, 20, 0, reps)).toBeCloseTo(6);
  });
  it('moves further when fast', () => {
    expect(rulerAdvance(8, -10, 5000, reps)).toBeCloseTo(11);
  });
  it('clamps to the scale', () => {
    expect(rulerAdvance(1, 500, 0, reps)).toBe(0);
    expect(rulerAdvance(99, -500, 0, reps)).toBe(100);
  });
});

describe('rulerStart', () => {
  it('prefers the value, then last session, then min', () => {
    expect(rulerStart(5, 8, reps)).toBe(5);
    expect(rulerStart(null, 8, reps)).toBe(8);
    expect(rulerStart(null, null, reps)).toBe(0);
  });
});
