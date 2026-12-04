import { move, rowWidth, shortName, slotLefts, targetIndex, togglePick } from './pickOrder';

describe('move', () => {
  test('moves an item right and left', () => {
    expect(move(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(move(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  test('same index and out-of-range from leave the order alone, and return a copy', () => {
    const ids = ['a', 'b'];
    expect(move(ids, 1, 1)).toEqual(['a', 'b']);
    expect(move(ids, 5, 0)).toEqual(['a', 'b']);
    expect(move(ids, 0, 0)).not.toBe(ids);
  });

  test('clamps the target to the ends', () => {
    expect(move(['a', 'b', 'c'], 1, -4)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b', 'c'], 0, 99)).toEqual(['b', 'c', 'a']);
  });
});

describe('targetIndex', () => {
  // Chips 100, 60, 80 wide with an 8 px gap: lefts 0, 108, 176; centres 50, 138, 216.
  const widths = [100, 60, 80];
  const gap = 8;

  test('no movement keeps the slot', () => {
    expect(targetIndex(0, 0, widths, gap)).toBe(0);
    expect(targetIndex(2, 0, widths, gap)).toBe(2);
  });

  test('passing a neighbour centre takes its slot', () => {
    // Chip 0's centre is 50. It must pass 138 to swap with chip 1.
    expect(targetIndex(0, 87, widths, gap)).toBe(0);
    expect(targetIndex(0, 89, widths, gap)).toBe(1);
    expect(targetIndex(0, 167, widths, gap)).toBe(2);
  });

  test('dragging left', () => {
    // Chip 2's centre is 216. It must pass 138 to take slot 1, and 50 to take slot 0.
    expect(targetIndex(2, -77, widths, gap)).toBe(2);
    expect(targetIndex(2, -79, widths, gap)).toBe(1);
    expect(targetIndex(2, -170, widths, gap)).toBe(0);
  });

  test('far drags clamp to the ends', () => {
    expect(targetIndex(1, 10_000, widths, gap)).toBe(2);
    expect(targetIndex(1, -10_000, widths, gap)).toBe(0);
  });

  test('an unknown chip index is returned unchanged', () => {
    expect(targetIndex(7, 40, widths, gap)).toBe(7);
  });
});

describe('slotLefts and rowWidth', () => {
  test('lays chips out left to right with gaps', () => {
    expect(slotLefts(['a', 'b', 'c'], { a: 100, b: 60, c: 80 }, 8)).toEqual({ a: 0, b: 108, c: 176 });
    expect(rowWidth(['a', 'b', 'c'], { a: 100, b: 60, c: 80 }, 8)).toBe(256);
  });

  test('unmeasured chips count as zero wide', () => {
    expect(slotLefts(['a', 'b'], { b: 50 }, 8)).toEqual({ a: 0, b: 8 });
    expect(rowWidth([], {}, 8)).toBe(0);
    expect(rowWidth(['a'], { a: 40 }, 8)).toBe(40);
  });
});

describe('shortName', () => {
  test('drops trailing parenthesised equipment', () => {
    expect(shortName('Bench Press (Barbell)')).toBe('Bench Press');
    expect(shortName('Pull-Up')).toBe('Pull-Up');
    expect(shortName('(Odd)')).toBe('(Odd)');
  });
});

describe('togglePick', () => {
  test('appends new picks in tap order and removes existing ones', () => {
    expect(togglePick([], 'a')).toEqual(['a']);
    expect(togglePick(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePick(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
});
