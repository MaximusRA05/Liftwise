import { sheetShouldClose } from './sheetDrag';

describe('sheetShouldClose', () => {
  test('short slow drag springs back', () => expect(sheetShouldClose(50, 100, 600)).toBe(false));
  test('long drag closes', () => expect(sheetShouldClose(200, 0, 600)).toBe(true));
  test('fast downward flick closes even when short', () => expect(sheetShouldClose(20, 1500, 600)).toBe(true));
  test('upward flick keeps it open', () => expect(sheetShouldClose(300, -1500, 600)).toBe(false));
  test('no movement never closes', () => expect(sheetShouldClose(0, 2000, 600)).toBe(false));
});
