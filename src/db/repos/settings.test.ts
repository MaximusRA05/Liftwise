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
    db.insert(settings).values({ key: 'activeRest', value: JSON.stringify({ x: 1 }), updatedAt: 1 }).run();
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS);
  });

  test('a corrupt stored value falls back to the default for that key', () => {
    const db = createTestDb();
    db.insert(settings).values({ key: 'haptics', value: '{not json', updatedAt: 1 }).run();
    db.insert(settings).values({ key: 'unit', value: '"lb"', updatedAt: 1 }).run();
    expect(() => getSettings(db)).not.toThrow();
    expect(getSettings(db)).toEqual({ ...DEFAULT_SETTINGS, unit: 'lb' });
  });
});
