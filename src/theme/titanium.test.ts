import { titanium } from './titanium';

test('signal red only in signal token', () => {
  const reds = Object.entries(titanium.color).filter(([, v]) => v.toLowerCase().includes('ff3b30'));
  expect(reds.map(([k]) => k)).toEqual(['signal']);
});

test('palette values', () =>
  expect(titanium.color).toMatchObject({ bg: '#0c0c0e', text: '#ededf0', accent: '#c9ccd6' }));

test('chromeStops match chrome stops and mockup positions', () => {
  expect(titanium.chromeStops).toHaveLength(titanium.chrome.length);
  expect(titanium.chromeStops).toEqual([0, 0.42, 0.52, 1]);
});

test('metal body matches the chosen light brushed chrome', () => {
  expect(titanium.metal.body).toEqual(['#f2f2f4', '#c4c4ca', '#8e8e96', '#9c9ca3', '#c9c9ce', '#e4e4e8', '#8c8c94']);
  expect(titanium.metal.bodyStops).toEqual([0, 0.22, 0.46, 0.58, 0.72, 0.86, 1]);
  expect(titanium.metal.bodyStops).toHaveLength(titanium.metal.body.length);
});
