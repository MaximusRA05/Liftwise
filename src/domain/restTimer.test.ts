import { restRemaining, adjustRest, restProgress, shouldBuzzOnExpiry, keepRestOnHydrate, REST_DONE_TTL_MS } from './restTimer';

describe('rest timer', () => {
  test('rest +15 / -15 floor', () => {
    expect(adjustRest(100_000, 90_000, 15)).toBe(115_000);
    expect(restRemaining(adjustRest(100_000, 90_000, -15), 90_000)).toBe(0);
  });

  test('remaining in seconds', () => expect(restRemaining(100_000, 90_000)).toBe(10));
  test('remaining never below 0', () => expect(restRemaining(90_000, 100_000)).toBe(0));

  test('adjusting an expired timer never ends it in the past', () =>
    expect(adjustRest(90_000, 100_000, -15)).toBe(100_000));

  test('+15 after expiry gives now + 15_000', () => {
    expect(adjustRest(90_000, 100_000, 15)).toBe(115_000);
    expect(restRemaining(adjustRest(90_000, 100_000, 15), 100_000)).toBe(15);
  });

  test('progress is the remaining fraction of the arc', () => {
    expect(restProgress(120, 120)).toBe(1);
    expect(restProgress(120, 60)).toBe(0.5);
  });
  test('progress is clamped to 0..1', () => {
    expect(restProgress(120, 200)).toBe(1);
    expect(restProgress(120, -5)).toBe(0);
  });
  test('progress is 0 for a zero-length rest', () => expect(restProgress(0, 0)).toBe(0));
});

describe('expiry haptic window', () => {
  test('buzzes when the expiry is seen at the end', () => expect(shouldBuzzOnExpiry(10_000, 10_000)).toBe(true));
  test('buzzes when the expiry is seen 500 ms late', () => expect(shouldBuzzOnExpiry(10_000, 10_500)).toBe(true));
  test('the window closes 2 s after the end', () => {
    expect(shouldBuzzOnExpiry(10_000, 12_000)).toBe(true);
    expect(shouldBuzzOnExpiry(10_000, 12_001)).toBe(false);
  });
  test('stays silent when resumed a minute after the end', () => expect(shouldBuzzOnExpiry(10_000, 70_000)).toBe(false));
  test('stays silent before the end', () => expect(shouldBuzzOnExpiry(10_000, 9_000)).toBe(false));
});

describe('keepRestOnHydrate', () => {
  test('keeps a running rest', () => expect(keepRestOnHydrate(1000, 500, true)).toBe(true));
  test('keeps a done rest at the cutoff', () => expect(keepRestOnHydrate(0, REST_DONE_TTL_MS, true)).toBe(true));
  test('drops a done rest past the cutoff', () => expect(keepRestOnHydrate(0, REST_DONE_TTL_MS + 1, true)).toBe(false));
  test('drops any rest without a workout', () => expect(keepRestOnHydrate(1000, 500, false)).toBe(false));
});
