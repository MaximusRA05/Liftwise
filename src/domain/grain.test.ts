import { grainLines } from './grain';

test('same seed gives the same lines', () => {
  expect(grainLines(4, 40)).toEqual(grainLines(4, 40));
});
test('different seeds give different lines', () => {
  expect(grainLines(4, 40)).not.toEqual(grainLines(5, 40));
});
test('every line is inside the height and opacity range, sorted by y', () => {
  const lines = grainLines(4, 40);
  expect(lines.length).toBe(Math.round(40 * 0.8));
  lines.forEach((l, i) => {
    expect(l.y).toBeGreaterThanOrEqual(0);
    expect(l.y).toBeLessThanOrEqual(40);
    expect(l.opacity).toBeGreaterThanOrEqual(0.02);
    expect(l.opacity).toBeLessThanOrEqual(0.12);
    if (i > 0) expect(l.y).toBeGreaterThanOrEqual(lines[i - 1].y);
  });
});
test('mixes light and dark streaks', () => {
  const lines = grainLines(4, 40);
  expect(lines.some((l) => l.light)).toBe(true);
  expect(lines.some((l) => !l.light)).toBe(true);
});
test('zero or negative height gives no lines', () => {
  expect(grainLines(4, 0)).toEqual([]);
  expect(grainLines(4, -5)).toEqual([]);
});
