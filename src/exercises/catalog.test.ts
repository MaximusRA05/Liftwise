import { mediaFor, secondaryFor, stepsFor, targetFor } from './catalog';

describe('catalog', () => {
  test('media urls point at the dataset on GitHub raw', () => {
    const m = mediaFor('ds-0025');
    expect(m?.gif).toMatch(/^https:\/\/raw\.githubusercontent\.com\/hasaneyldrm\/exercises-dataset\/main\/videos\/.+\.gif$/);
    expect(m?.image).toMatch(/\/images\/.+\.jpg$/);
  });
  test('unknown, custom and legacy ids have no media or details', () => {
    expect(mediaFor('bench-press-barbell')).toBeNull();
    expect(stepsFor('nope')).toEqual([]);
    expect(targetFor('nope')).toBeNull();
    expect(secondaryFor('nope')).toEqual([]);
  });
  test('details of a known exercise', () => {
    expect(stepsFor('ds-0025').length).toBeGreaterThan(0);
    expect(targetFor('ds-0025')).toBe('pectorals');
  });
});
