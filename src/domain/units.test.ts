import { toKg, fromKg, formatWeight, formatDistance, formatDuration, distanceToM, distanceFromM } from './units';

describe('units', () => {
  test('lb round-trip is exact for display', () => {
    expect(formatWeight(toKg(225, 'lb'), 'lb')).toBe('225');
    expect(formatWeight(toKg(82.5, 'kg'), 'kg')).toBe('82.5');
  });
  test('toKg converts lb using 0.45359237', () => {
    expect(toKg(1, 'lb')).toBeCloseTo(0.45359237, 10);
    expect(toKg(10, 'kg')).toBe(10);
  });
  test('fromKg converts kg to lb', () => {
    expect(fromKg(0.45359237, 'lb')).toBeCloseTo(1, 10);
    expect(fromKg(5, 'kg')).toBe(5);
  });
  test('formatWeight strips trailing zeros and caps at 2 decimals', () => {
    expect(formatWeight(100, 'kg')).toBe('100');
    expect(formatWeight(82.456, 'kg')).toBe('82.46');
    expect(formatWeight(82.5, 'kg')).toBe('82.5');
  });
  test('formatDistance uses km or mi with 2 decimals', () => {
    expect(formatDistance(5000, 'kg')).toBe('5 km');
    expect(formatDistance(1609.344, 'lb')).toBe('1 mi');
    expect(formatDistance(1234, 'kg')).toBe('1.23 km');
  });
  test('distance converts between display units and meters', () => {
    expect(distanceToM(5, 'kg')).toBe(5000);
    expect(distanceFromM(5000, 'kg')).toBe(5);
    expect(distanceToM(1, 'lb')).toBe(1609.344);
    expect(distanceFromM(1609.344, 'lb')).toBeCloseTo(1, 10);
  });
  test('formatDuration', () => {
    expect(formatDuration(84)).toBe('1:24');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(3600)).toBe('1:00:00');
  });
});
