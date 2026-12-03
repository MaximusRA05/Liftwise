import { nextFocus, shouldStartRest, type FlowExercise } from './supersetFlow';

// A: 2 sets, B: 3 sets, both in group 'A'
const grouped = (done: string[]): FlowExercise[] => [
  { id: 'A', group: 'A', sets: [{ id: 'a1', completed: done.includes('a1') }, { id: 'a2', completed: done.includes('a2') }] },
  {
    id: 'B',
    group: 'A',
    sets: [
      { id: 'b1', completed: done.includes('b1') },
      { id: 'b2', completed: done.includes('b2') },
      { id: 'b3', completed: done.includes('b3') },
    ],
  },
];

const ss = grouped([]);
const ssAfterB1 = grouped(['a1', 'b1']);
const ssRound3 = grouped(['a1', 'a2', 'b1', 'b2']);

// X: 2 sets, Y: 2 sets, both ungrouped
const ungrouped = (done: string[]): FlowExercise[] => [
  { id: 'X', group: null, sets: [{ id: 'x1', completed: done.includes('x1') }, { id: 'x2', completed: done.includes('x2') }] },
  { id: 'Y', group: null, sets: [{ id: 'y1', completed: done.includes('y1') }, { id: 'y2', completed: done.includes('y2') }] },
];

describe('superset flow', () => {
  test('superset alternates', () => expect(nextFocus(ss, { exerciseId: 'A', setId: 'a1' })).toEqual({ exerciseId: 'B', setId: 'b1' }));
  test('no rest mid-round', () => expect(shouldStartRest(ss, { exerciseId: 'A', setId: 'a1' })).toBe(false));
  test('rest after round', () => expect(shouldStartRest(ssAfterB1, { exerciseId: 'B', setId: 'b1' })).toBe(true));
  test('skips exercises with no sets left in the round', () => {
    // A fully done, B has b3 left
    expect(nextFocus(ssRound3, { exerciseId: 'B', setId: 'b2' })).toEqual({ exerciseId: 'B', setId: 'b3' });
    expect(shouldStartRest(ssRound3, { exerciseId: 'B', setId: 'b2' })).toBe(true);
  });
  test('superset wraps back to the first exercise for the next round', () =>
    expect(nextFocus(ssAfterB1, { exerciseId: 'B', setId: 'b1' })).toEqual({ exerciseId: 'A', setId: 'a2' }));
  test('superset returns null when everything is done', () =>
    expect(nextFocus(grouped(['a1', 'a2', 'b1', 'b2', 'b3']), { exerciseId: 'B', setId: 'b3' })).toBeNull());

  test('ungrouped: next set of the same exercise', () =>
    expect(nextFocus(ungrouped([]), { exerciseId: 'X', setId: 'x1' })).toEqual({ exerciseId: 'X', setId: 'x2' }));
  test('ungrouped: then first incomplete set of the next exercise', () =>
    expect(nextFocus(ungrouped(['x1', 'x2']), { exerciseId: 'X', setId: 'x2' })).toEqual({ exerciseId: 'Y', setId: 'y1' }));
  test('ungrouped: wraps back to an earlier exercise with a skipped set', () =>
    // x1 was skipped; the just-completed y2 is the last set in the list
    expect(nextFocus(
      [
        { id: 'X', group: null, sets: [{ id: 'x1', completed: false }, { id: 'x2', completed: true }] },
        { id: 'Y', group: null, sets: [{ id: 'y1', completed: true }, { id: 'y2', completed: false }] },
      ],
      { exerciseId: 'Y', setId: 'y2' },
    )).toEqual({ exerciseId: 'X', setId: 'x1' }));
  test('ungrouped: null when everything is done', () =>
    expect(nextFocus(ungrouped(['x1', 'x2', 'y1', 'y2']), { exerciseId: 'Y', setId: 'y2' })).toBeNull());
  test('ungrouped: always rests after a set', () => {
    expect(shouldStartRest(ungrouped([]), { exerciseId: 'X', setId: 'x1' })).toBe(true);
    expect(shouldStartRest(ungrouped(['x1']), { exerciseId: 'X', setId: 'x2' })).toBe(true);
  });
});
