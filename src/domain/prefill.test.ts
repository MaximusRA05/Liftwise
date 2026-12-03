import { EMPTY_SET } from './types';
import { prefillSet } from './prefill';

const v = (kg: number, reps: number) => ({ ...EMPTY_SET, kg, reps });

describe('prefillSet', () => {
  test('last session wins over routine target', () =>
    expect(prefillSet(1, [v(60, 10), v(80, 8)], [v(70, 8), v(70, 8)], null)).toMatchObject({ kg: 80, reps: 8 }));

  test('routine target when no history', () =>
    expect(prefillSet(0, [], [v(70, 8)], null)).toMatchObject({ kg: 70, reps: 8 }));

  test('previous set as last resort', () =>
    expect(prefillSet(2, [], [], v(50, 12))).toMatchObject({ kg: 50, reps: 12 }));

  test('rpe never pre-filled', () =>
    expect(prefillSet(0, [{ ...v(80, 8), rpe: 8 }], [], null).rpe).toBeNull());

  test('empty set when nothing to go on', () =>
    expect(prefillSet(0, [], [], null)).toEqual(EMPTY_SET));

  test('falls through to routine target when last session has no set at this position', () =>
    expect(prefillSet(1, [v(60, 10)], [v(70, 8), v(75, 6)], null)).toMatchObject({ kg: 75, reps: 6 }));
});
