import { createFirstTimeGate } from './firstTime';

describe('createFirstTimeGate', () => {
  test('is true once, then false', () => {
    const gate = createFirstTimeGate();
    expect(gate()).toBe(true);
    expect(gate()).toBe(false);
    expect(gate()).toBe(false);
  });

  test('gates are independent', () => {
    const a = createFirstTimeGate();
    const b = createFirstTimeGate();
    expect(a()).toBe(true);
    expect(b()).toBe(true);
    expect(a()).toBe(false);
  });
});
