import { coverage, dragStretch, dropIndex, hoverIndex, rubberBand } from './tabDrag';

describe('rubberBand', () => {
  it('passes through inside the bar', () => {
    expect(rubberBand(0, 240)).toBe(0);
    expect(rubberBand(120, 240)).toBe(120);
    expect(rubberBand(240, 240)).toBe(240);
  });

  it('resists past either end and never goes 28 px out', () => {
    expect(rubberBand(-60, 240)).toBeCloseTo(-14);
    expect(rubberBand(300, 240)).toBeCloseTo(254);
    expect(rubberBand(-10000, 240)).toBeGreaterThan(-28);
    expect(rubberBand(10000, 240)).toBeLessThan(268);
  });
});

describe('hoverIndex', () => {
  it('picks the nearest tab and clamps to the bar', () => {
    expect(hoverIndex(0, 80, 4)).toBe(0);
    expect(hoverIndex(39, 80, 4)).toBe(0);
    expect(hoverIndex(41, 80, 4)).toBe(1);
    expect(hoverIndex(-20, 80, 4)).toBe(0);
    expect(hoverIndex(400, 80, 4)).toBe(3);
  });

  it('is 0 before the bar is measured', () => {
    expect(hoverIndex(50, 0, 4)).toBe(0);
  });
});

describe('dropIndex', () => {
  it('settles on the nearest tab when let go still', () => {
    expect(dropIndex(150, 0, 80, 4)).toBe(2);
  });

  it('carries on with a flick in either direction', () => {
    expect(dropIndex(100, 1200, 80, 4)).toBe(3);
    expect(dropIndex(100, -900, 80, 4)).toBe(0);
  });

  it('never leaves the bar', () => {
    expect(dropIndex(230, 9000, 80, 4)).toBe(3);
    expect(dropIndex(10, -9000, 80, 4)).toBe(0);
  });
});

describe('dragStretch', () => {
  it('is 1 x 1 at rest', () => {
    expect(dragStretch(0)).toEqual({ sx: 1, sy: 1 });
  });

  it('stretches and thins with speed either way, capped', () => {
    const a = dragStretch(520);
    expect(a.sx).toBeCloseTo(1.2);
    expect(a.sy).toBeCloseTo(0.89);
    expect(dragStretch(-520)).toEqual(a);
    expect(dragStretch(99999).sx).toBeCloseTo(1.32);
  });
});

describe('coverage', () => {
  it('is 1 centred, 0 a slot away, linear between', () => {
    expect(coverage(120, 120, 80)).toBe(1);
    expect(coverage(160, 120, 80)).toBe(0.5);
    expect(coverage(200, 120, 80)).toBe(0);
    expect(coverage(400, 120, 80)).toBe(0);
  });
});
