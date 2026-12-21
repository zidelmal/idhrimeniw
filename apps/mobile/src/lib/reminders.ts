import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { cleanReminders, parseTime, toneOf, type Reminder } from '@/engine/reminders';

const CHANNEL = 'reminders';
const supported = Platform.OS === 'android' || Platform.OS === 'ios';

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Shown while the app is open too (a reminder is only useful if it is seen). */
export function setupNotificationHandler(): void {
  if (!supported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}

async function ensureChannel(name: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  // The channel must exist before the permission prompt can appear on Android 13+.
  // The lint plugin cannot see enums behind the package's `export *`; the type checker can.
  // Expo Go on Android cannot create channels (it rejects the call): carry on, the default channel is used then.
  // eslint-disable-next-line import/namespace
  await Notifications.setNotificationChannelAsync(CHANNEL, { name, importance: Notifications.AndroidImportance.DEFAULT }).catch(() => undefined);
}

export async function getPermission(): Promise<PermissionState> {
  if (!supported) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPermission(channelName: string): Promise<PermissionState> {
  if (!supported) return 'unsupported';
  await ensureChannel(channelName);
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export const openSystemSettings = (): Promise<void> => Linking.openSettings();

export type ReminderTexts = { channel: string; title: string; morning: string; day: string };

/**
 * Makes the scheduled notifications match the settings: everything is cancelled, then each enabled reminder is
 * scheduled once a day. Cheap and idempotent, so it can run whenever the reminders or the language change.
 */
export async function syncReminders(reminders: Reminder[], texts: ReminderTexts): Promise<void> {
  if (!supported) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const active = cleanReminders(reminders).filter((r) => r.on);
  if (active.length === 0) return;
  if ((await getPermission()) !== 'granted') return;
  await ensureChannel(texts.channel);
  for (const r of active) {
    const { hour, minute } = parseTime(r.time);
    await Notifications.scheduleNotificationAsync({
      content: { title: texts.title, body: toneOf(r.time) === 'morning' ? texts.morning : texts.day, data: { url: '/transaction/new' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
    });
  }
}
