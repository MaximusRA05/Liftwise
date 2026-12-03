import { createTestDb } from '../db/testDb';
import { getSettings } from '../db/repos/settings';
import { restRemaining } from '../domain/restTimer';
import { cancelScheduledNotificationAsync, scheduleNotificationAsync } from 'expo-notifications';
import { useRest } from './restStore';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual<typeof import('crypto')>('crypto').randomUUID }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  setNotificationChannelAsync: jest.fn(async () => null),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

beforeEach(() => {
  useRest.setState({ endsAt: null, totalSec: 0, nextLabel: null, notificationId: null });
  jest.clearAllMocks();
});

describe('rest store', () => {
  test('start sets the end time and the remaining time counts down', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    const { endsAt, totalSec } = useRest.getState();
    expect(totalSec).toBe(120);
    expect(restRemaining(endsAt!, 30_000)).toBe(90);
  });

  test('adjust(+15) adds 15 seconds to the remaining time', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    useRest.getState().adjust(db, 15, 30_000);
    expect(restRemaining(useRest.getState().endsAt!, 30_000)).toBe(105);
  });

  test('skip clears the rest', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    useRest.getState().skip(db);
    expect(useRest.getState().endsAt).toBeNull();
  });

  test('state survives re-creation from the settings row', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    const endsAt = useRest.getState().endsAt;
    useRest.setState({ endsAt: null, totalSec: 0, nextLabel: null, notificationId: null });
    useRest.getState().hydrate(db, 30_000);
    expect(useRest.getState().endsAt).toBe(endsAt);
    expect(useRest.getState().totalSec).toBe(120);
  });

  test('hydrate clears a rest that expired while the app was closed', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    useRest.setState({ endsAt: null, totalSec: 0, nextLabel: null, notificationId: null });
    useRest.getState().hydrate(db, 200_000);
    expect(useRest.getState().endsAt).toBeNull();
    // Cleared from the row too, so the next launch does not resurrect it.
    useRest.getState().hydrate(db, 0);
    expect(useRest.getState().endsAt).toBeNull();
  });

  test('getSettings ignores the activeRest row', () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    expect(getSettings(db)).not.toHaveProperty('activeRest');
  });

  test('start schedules a time-interval notification and keeps its id', async () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0, 'Bench Press 82.5 kg × 8');
    await new Promise((r) => setTimeout(r, 0));
    expect(scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ body: 'Rest over — next: Bench Press 82.5 kg × 8' }),
        trigger: expect.objectContaining({ type: 'timeInterval', seconds: 120 }),
      }),
    );
    expect(useRest.getState().notificationId).toBe('notif-1');
  });

  test('skip cancels the scheduled notification', async () => {
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    await new Promise((r) => setTimeout(r, 0));
    useRest.getState().skip(db);
    expect(cancelScheduledNotificationAsync).toHaveBeenCalledWith('notif-1');
  });

  test('a denied notification permission leaves the timer running without a notification', async () => {
    const { getPermissionsAsync, requestPermissionsAsync } = jest.requireMock('expo-notifications');
    getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true, status: 'denied' });
    requestPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false, status: 'denied' });
    const db = createTestDb();
    useRest.getState().start(db, 120, 0);
    await new Promise((r) => setTimeout(r, 0));
    expect(scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(useRest.getState().endsAt).toBe(120_000);
  });
});
