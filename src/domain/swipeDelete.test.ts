import { deletedSetLabel, isSwipeArmed, SWIPE_ARM_AT } from './swipeDelete';

describe('swipeDelete', () => {
  test('arms at half the width and not before', () => {
    expect(isSwipeArmed(-199, 400, SWIPE_ARM_AT)).toBe(false);
    expect(isSwipeArmed(-200, 400, SWIPE_ARM_AT)).toBe(true);
    expect(isSwipeArmed(-380, 400, SWIPE_ARM_AT)).toBe(true);
  });
  test('an unmeasured row never arms', () => {
    expect(isSwipeArmed(-50, 0, SWIPE_ARM_AT)).toBe(false);
  });
  test('toast label uses the number or the type letter', () => {
    expect(deletedSetLabel('normal', 2)).toBe('SET 3 DELETED');
    expect(deletedSetLabel('warmup', 0)).toBe('SET W DELETED');
  });
});
