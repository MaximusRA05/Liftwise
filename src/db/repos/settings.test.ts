import { createTestDb } from '../testDb';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from './settings';
import { settings } from '../schema';

describe('settings repo', () => {
  test('defaults', () => expect(getSettings(createTestDb())).toEqual(DEFAULT_SETTINGS));

  test('update persists', () => {
    const db = createTestDb();
    updateSettings(db, { unit: 'lb' });
    expect(getSettings(db).unit).toBe('lb');
  });

  test('update returns merged settings and keeps untouched keys', () => {
    const db = createTestDb();
    const next = updateSettings(db, { haptics: false });
    expect(next).toEqual({ ...DEFAULT_SETTINGS, haptics: false });
  });

  test('ignores unknown stored keys', () => {
    const db = createTestDb();
    db.insert(settings).values({ key: 'activeRest', value: JSON.stringify({ x: 1 }) }).run();
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS);
  });
});
