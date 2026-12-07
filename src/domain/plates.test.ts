import { deltaLabel, plateCaption, platesPerSide } from './plates';

describe('platesPerSide', () => {
  test('empty bar', () => expect(platesPerSide(20)).toEqual({ plates: [], remainder: 0 }));
  test('below the bar is null', () => expect(platesPerSide(15)).toBeNull());
  test('60 kg is 20 per side', () => expect(platesPerSide(60)).toEqual({ plates: [20], remainder: 0 }));
  test('greedy mix', () => expect(platesPerSide(80)?.plates).toEqual([25, 5]));
  test('small plates', () => expect(platesPerSide(82.5)?.plates).toEqual([25, 5, 1.25]));
  test('reports what plates cannot make', () => expect(platesPerSide(21)).toEqual({ plates: [], remainder: 0.5 }));
  test('lb set', () => expect(platesPerSide(135, 45, [45, 35, 25, 10, 5, 2.5])?.plates).toEqual([45]));
});

describe('plateCaption', () => {
  test('kg', () => expect(plateCaption(80, 'kg')).toBe('PER SIDE: 25 + 5'));
  test('empty bar', () => expect(plateCaption(20, 'kg')).toBe('EMPTY BAR · 20 KG'));
  test('hidden below bar', () => expect(plateCaption(10, 'kg')).toBeNull());
  test('lb', () => expect(plateCaption(225, 'lb')).toBe('PER SIDE: 45 + 45'));
  test('says what plates cannot make', () => expect(plateCaption(24.5, 'kg')).toBe('PER SIDE: 1.25 · 1 KG SHORT'));
});

describe('deltaLabel', () => {
  test('none', () => expect(deltaLabel(null)).toBeNull());
  test('same', () => expect(deltaLabel(0)).toBe('SAME AS LAST'));
  test('up', () => expect(deltaLabel(2.5)).toBe('+2.5 VS LAST'));
  test('down', () => expect(deltaLabel(-5)).toBe('−5 VS LAST'));
});
