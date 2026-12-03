import type { SetField, Unit } from './types';

/** All values are in DISPLAY units (lb, mi, km, etc.), not stored kg/meters. */
export interface DialScale {
  step: number;
  mid: number;
  major: number;
  labelEvery: number;
  min: number;
  max: number;
  decimals: number;
}

function decimalsOf(step: number): number {
  const frac = String(step).split('.')[1];
  return frac ? frac.length : 0;
}

export function dialScale(field: SetField, unit: Unit, plateStepKg?: number): DialScale {
  switch (field) {
    case 'kg': {
      if (unit === 'lb') {
        return { step: 1, mid: 5, major: 10, labelEvery: 20, min: 0, max: 1100, decimals: 0 };
      }
      const step = plateStepKg ?? 0.5;
      return { step, mid: 2.5, major: 5, labelEvery: 10, min: 0, max: 500, decimals: decimalsOf(step) };
    }
    case 'reps':
      return { step: 1, mid: 5, major: 10, labelEvery: 10, min: 0, max: 100, decimals: 0 };
    case 'rpe':
      return { step: 0.5, mid: 1, major: 1, labelEvery: 1, min: 6, max: 10, decimals: 1 };
    case 'durationSec':
      return { step: 5, mid: 15, major: 30, labelEvery: 60, min: 0, max: 7200, decimals: 0 };
    case 'distanceM':
      return { step: 0.1, mid: 0.5, major: 1, labelEvery: 1, min: 0, max: 100, decimals: 1 };
  }
}

/** Clamp to the scale, then round to its step. Rounding goes through toFixed so 0.5 steps stay exact. */
export function snap(value: number, scale: DialScale): number {
  'worklet';
  const clamp = (v: number) => Math.min(scale.max, Math.max(scale.min, v));
  const rounded = Math.round(clamp(value) / scale.step) * scale.step;
  return clamp(Number(rounded.toFixed(scale.decimals)));
}

/** Dragging left (negative dx) increases the value. The needle is fixed and the ticks move. */
export function valueFromDrag(start: number, dxPx: number, pxPerStep: number, scale: DialScale): number {
  'worklet';
  const steps = -dxPx / pxPerStep;
  return snap(start + steps * scale.step, scale);
}

/** Number of step ticks between two values, for haptics. */
export function ticksBetween(a: number, b: number, scale: DialScale): number {
  return Math.round(Math.abs(snap(b, scale) - snap(a, scale)) / scale.step);
}
