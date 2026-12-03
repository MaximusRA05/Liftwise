import { restRemaining, adjustRest, restProgress } from './restTimer';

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
