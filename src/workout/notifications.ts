import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { restRemaining } from '../domain/restTimer';

const CHANNEL_ID = 'rest';

let channelReady: Promise<unknown> | null = null;

/** Android needs a channel before a notification can post. iOS has none, so this is a no-op there. */
function ensureChannel(): Promise<unknown> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelReady ??= Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Rest timer',
    importance: AndroidImportance.HIGH,
  });
  return channelReady;
}

/**
 * Asks for permission only when a rest first needs it, never at launch.
 * Returns false when permission is denied, so the caller can carry on without a notification.
 */
export async function requestRestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

/**
 * Schedules the "rest over" notification for `endsAt`. Resolves to the notification id, or null when
 * nothing was scheduled (already expired, permission denied, or the platform refused). Never throws.
 */
export async function scheduleRestDone(endsAt: number, nextLabel?: string | null, now = Date.now()): Promise<string | null> {
  const seconds = Math.ceil(restRemaining(endsAt, now));
  if (seconds <= 0) return null;
  try {
    if (!(await requestRestPermission())) return null;
    await ensureChannel();
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Liftwise',
        body: nextLabel ? `Rest over — next: ${nextLabel}` : 'Rest over',
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
        channelId: CHANNEL_ID,
      },
    });
  } catch {
    return null;
  }
}

/** Cancels a scheduled rest notification. A missing or already-fired id is harmless. */
export async function cancelRestDone(id: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Nothing to cancel, or the platform refused. Either way the timer state is already correct.
  }
}
