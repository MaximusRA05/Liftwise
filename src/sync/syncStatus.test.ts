import { syncStatusLine } from './syncStatus';

const MIN = 60_000;
test('formats the status line', () => {
  expect(syncStatusLine(null, 1000, null)).toBe('Not synced yet');
  expect(syncStatusLine(1000, 1000 + 30_000, null)).toBe('Synced just now');
  expect(syncStatusLine(0, 5 * MIN, null)).toBe('Synced 5 min ago');
  expect(syncStatusLine(0, 120 * MIN, null)).toBe('Synced 2 h ago');
  expect(syncStatusLine(0, 49 * 60 * MIN, null)).toBe('Synced 2 d ago');
  expect(syncStatusLine(5000, 1000, null)).toBe('Synced just now');
});
test('an error replaces the time', () => {
  expect(syncStatusLine(0, MIN, 'Could not reach the server.')).toBe('Could not reach the server.');
});
