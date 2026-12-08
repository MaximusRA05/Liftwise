import { isSlideComplete, slideFinishLabel, SLIDE_COMPLETE_AT } from './slideFinish';

test('completes at 90% of travel and beyond', () => {
  expect(SLIDE_COMPLETE_AT).toBe(0.9);
  expect(isSlideComplete(90, 100, SLIDE_COMPLETE_AT)).toBe(true);
  expect(isSlideComplete(120, 100, SLIDE_COMPLETE_AT)).toBe(true);
  expect(isSlideComplete(89.9, 100, SLIDE_COMPLETE_AT)).toBe(false);
});

test('never completes before the track is measured', () => {
  expect(isSlideComplete(0, 0, SLIDE_COMPLETE_AT)).toBe(false);
  expect(isSlideComplete(50, 0, SLIDE_COMPLETE_AT)).toBe(false);
});

test('label says what drops', () => {
  expect(slideFinishLabel(0)).toBe('FINISH ›››');
  expect(slideFinishLabel(1)).toBe('FINISH · 1 DROP');
  expect(slideFinishLabel(3)).toBe('FINISH · 3 DROP');
});
