import { EMPTY_SET, type SetType } from './types';
import { dialStart, prefillSet, quickLogFill, previousFor, workingOrdinal } from './prefill';

const v = (kg: number, reps: number) => ({ ...EMPTY_SET, kg, reps });
const sets = (...types: SetType[]) => types.map((setType) => ({ setType }));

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

  // (a) The last session had a warm-up before its working sets.
  test('a warm-up in the current workout does not shift the working ordinal', () => {
    const current = sets('warmup', 'normal', 'normal');
    expect(workingOrdinal(current, 1)).toBe(0);
    expect(workingOrdinal(current, 2)).toBe(1);
    const lastSession = [v(100, 5), v(105, 3)];
    expect(previousFor(current, 1, lastSession)).toMatchObject({ kg: 100, reps: 5 });
    expect(previousFor(current, 2, lastSession)).toMatchObject({ kg: 105, reps: 3 });
    expect(prefillSet(workingOrdinal(current, 1), lastSession, [], null)).toMatchObject({ kg: 100, reps: 5 });
  });

  // (b) The last session skipped working set #2 (null). Set #2 falls through, #3 still matches #3.
  test('a skipped working set in the last session falls through while later sets keep their match', () => {
    const lastSession = [v(60, 10), null, v(80, 8)];
    const routine = [v(70, 8), v(75, 6), v(76, 6)];
    expect(previousFor(sets('normal', 'normal', 'normal'), 1, lastSession)).toBeNull();
    expect(prefillSet(1, lastSession, routine, null)).toMatchObject({ kg: 75, reps: 6 });
    expect(prefillSet(1, lastSession, [], v(50, 12))).toMatchObject({ kg: 50, reps: 12 });
    expect(previousFor(sets('normal', 'normal', 'normal'), 2, lastSession)).toMatchObject({ kg: 80, reps: 8 });
    expect(prefillSet(2, lastSession, routine, null)).toMatchObject({ kg: 80, reps: 8 });
  });

  // (c) A warm-up set in the current workout gets no last-session match.
  test('a current warm-up set gets no last-session PREV or prefill', () => {
    const current = sets('warmup');
    expect(previousFor(current, 0, [v(80, 8)])).toBeNull();
    expect(prefillSet(workingOrdinal(current, 0), [v(80, 8)], [v(70, 8)], null)).toEqual({ ...EMPTY_SET });
    expect(prefillSet(null, [v(80, 8)], [], v(40, 10))).toMatchObject({ kg: 40, reps: 10 });
  });
});

describe('dialStart', () => {
  const bb = { type: 'weight_reps' as const, equipment: 'barbell' };
  const row = (setType: SetType, kg: number | null, reps: number | null = null) => ({ ...EMPTY_SET, setType, kg, reps });

  test('keeps a field that already has a value', () =>
    expect(dialStart('kg', [row('normal', 60)], 0, [], bb)).toBeNull());

  test('nearest earlier set in this workout wins', () =>
    expect(dialStart('kg', [row('normal', 60), row('normal', 70), row('normal', null)], 2, [v(100, 5)], bb)).toBe(70));

  test('then last session at the same working ordinal', () =>
    expect(dialStart('kg', [row('normal', null)], 0, [v(80, 8)], bb)).toBe(80));

  test('then the last value of last session when it had fewer sets', () =>
    expect(dialStart('kg', [row('warmup', null), row('normal', null), row('normal', null)], 2, [v(80, 8)], bb)).toBe(80));

  test('a never-logged barbell lift starts at the empty bar', () =>
    expect(dialStart('kg', [row('normal', null)], 0, [], bb)).toBe(20));

  test('reps start at 8, rpe never', () => {
    expect(dialStart('reps', [row('normal', null)], 0, [], bb)).toBe(8);
    expect(dialStart('rpe', [row('normal', null)], 0, [], bb)).toBeNull();
  });

  test('no weight guess for added weight on bodyweight moves', () =>
    expect(dialStart('kg', [row('normal', null)], 0, [], { type: 'weighted_bodyweight', equipment: 'bodyweight' })).toBeNull());
});

describe('quickLogFill', () => {
  const bb = { type: 'weight_reps' as const, equipment: 'barbell' };
  const row = (kg: number | null, reps: number | null) => ({ ...EMPTY_SET, setType: 'normal' as SetType, kg, reps });

  test('copies the set above into an empty set', () =>
    expect(quickLogFill(['kg', 'reps', 'rpe'], [{ ...row(80, 8), rpe: 9 }, row(null, null)], 1, [], bb)).toEqual({ kg: 80, reps: 8 }));

  test('fills only the empty fields', () =>
    expect(quickLogFill(['kg', 'reps'], [row(80, 8), row(85, null)], 1, [], bb)).toEqual({ reps: 8 }));

  test('never guesses: nothing used before means nothing filled', () =>
    expect(quickLogFill(['kg', 'reps'], [row(null, null)], 0, [], bb)).toEqual({}));
});
