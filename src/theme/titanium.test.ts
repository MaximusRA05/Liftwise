import { titanium } from './titanium';

test('signal red only in signal token', () => {
  const reds = Object.entries(titanium.color).filter(([, v]) => v.toLowerCase().includes('ff3b30'));
  expect(reds.map(([k]) => k)).toEqual(['signal']);
});

test('palette values', () =>
  expect(titanium.color).toMatchObject({ bg: '#0c0c0e', text: '#ededf0', accent: '#c9ccd6' }));
