import { isPrMoment, shouldPlayMoment } from './prMoment';
import type { PrKind } from './types';
const s = (completed: boolean, prs: PrKind[] = []) => ({ completed, prs });

test('ticking a set that earns a PR is a moment', () => {
  expect(isPrMoment(s(false), s(true, ['heaviest']))).toBe(true);
});
test('ticking a set with no PR is not', () => {
  expect(isPrMoment(s(false), s(true))).toBe(false);
});
test('a set that was already complete is not (reopen, recompute)', () => {
  expect(isPrMoment(s(true, ['heaviest']), s(true, ['heaviest']))).toBe(false);
  expect(isPrMoment(s(true), s(true, ['heaviest']))).toBe(false);
});
test('unticking is not', () => {
  expect(isPrMoment(s(true, ['heaviest']), s(false))).toBe(false);
});
test('missing snapshots are not', () => {
  expect(isPrMoment(null, s(true, ['heaviest']))).toBe(false);
  expect(isPrMoment(s(false), null)).toBe(false);
});

test('only a token newer than the seen one plays', () => {
  expect(shouldPlayMoment(1, 0)).toBe(true);
  expect(shouldPlayMoment(1, 1)).toBe(false);
  expect(shouldPlayMoment(0, 0)).toBe(false);
  expect(shouldPlayMoment(2, 1)).toBe(true);
});
