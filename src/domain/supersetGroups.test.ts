import { groupLabels, nextGroupLetter } from './supersetGroups';

test('the next group letter is the first one no exercise uses', () => {
  expect(nextGroupLetter([])).toBe('A');
  expect(nextGroupLetter(['A', null, 'B'])).toBe('C');
  expect(nextGroupLetter(['B'])).toBe('A');
});

test('group labels follow the order groups first appear in', () => {
  const labels = groupLabels([
    { supersetGroup: null },
    { supersetGroup: 'C' },
    { supersetGroup: 'C' },
    { supersetGroup: 'A' },
  ]);
  expect(labels.get('C')).toBe('A');
  expect(labels.get('A')).toBe('B');
});
