import { layoutLine, linePath, polylineLength, yDomain } from './lineChartLayout';

const PAD = { left: 40, right: 10, top: 10, bottom: 20 };

describe('yDomain', () => {
  test('an empty series gets a 0 to 1 domain', () => {
    expect(yDomain([])).toEqual({ min: 0, max: 1 });
  });

  test('a flat series is widened around its value', () => {
    const { min, max } = yDomain([100]);
    expect(min).toBeCloseTo(90, 6);
    expect(max).toBeCloseTo(110, 6);
  });

  test('a flat zero series stays at or above zero', () => {
    expect(yDomain([0])).toEqual({ min: 0, max: 1 });
  });

  test('a varying series gets 8% headroom, and never dips below zero when it starts there', () => {
    const { min, max } = yDomain([10, 20]);
    expect(min).toBeCloseTo(9.2, 6);
    expect(max).toBeCloseTo(20.8, 6);
    expect(yDomain([0, 10]).min).toBe(0);
  });
});

describe('layoutLine', () => {
  test('a single point is centred in the plot area', () => {
    const { points } = layoutLine([{ t: 5, v: 42 }], 300, 200, PAD);
    expect(points).toHaveLength(1);
    expect(points[0].x).toBeCloseTo(PAD.left + (300 - PAD.left - PAD.right) / 2, 6);
    expect(points[0].y).toBeCloseTo(PAD.top + (200 - PAD.top - PAD.bottom) / 2, 6);
  });

  test('the first and last points sit on the plot edges, and higher values draw higher', () => {
    const { points } = layoutLine(
      [
        { t: 1, v: 10 },
        { t: 2, v: 30 },
        { t: 3, v: 20 },
      ],
      300,
      200,
      PAD,
    );
    expect(points[0].x).toBeCloseTo(PAD.left, 6);
    expect(points[2].x).toBeCloseTo(300 - PAD.right, 6);
    expect(points[1].y).toBeLessThan(points[2].y);
    expect(points[2].y).toBeLessThan(points[0].y);
    // The extremes sit inside the plot area, with headroom from yDomain.
    expect(points[1].y).toBeGreaterThan(PAD.top);
    expect(points[0].y).toBeLessThan(200 - PAD.bottom);
  });

  test('points that share one timestamp are centred horizontally', () => {
    const { points } = layoutLine(
      [
        { t: 7, v: 1 },
        { t: 7, v: 2 },
      ],
      300,
      200,
      PAD,
    );
    const centre = PAD.left + (300 - PAD.left - PAD.right) / 2;
    expect(points[0].x).toBeCloseTo(centre, 6);
    expect(points[1].x).toBeCloseTo(centre, 6);
  });

  test('an empty series has no points', () => {
    expect(layoutLine([], 300, 200, PAD).points).toEqual([]);
  });
});

describe('linePath', () => {
  test('joins points with move and line commands', () => {
    expect(linePath([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe('M 1 2 L 3 4');
  });

  test('is empty for no points', () => {
    expect(linePath([])).toBe('');
  });
});

describe('polylineLength', () => {
  test('none or one point is 0', () => {
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([{ x: 0, y: 0 }])).toBe(0);
  });

  test('sums segment lengths', () => {
    expect(polylineLength([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBe(5);
    expect(polylineLength([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 10 }])).toBe(11);
  });
});
