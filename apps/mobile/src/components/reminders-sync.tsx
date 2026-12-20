import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { setupNotificationHandler, syncReminders } from '@/lib/reminders';
import { useApp } from '@/providers/app-provider';

/**
 * Keeps the scheduled reminders in line with the settings and opens the new-operation form when one is tapped.
 * Renders nothing. Local notifications only: no token, no server.
 */
export function RemindersSync() {
  const { t, settings } = useApp();
  const { onboarded, reminders } = settings;
  const texts = { channel: t('rem.channel'), title: t('rem.notifTitle'), morning: t('rem.bodyMorning'), day: t('rem.bodyDay') };

  useEffect(() => {
    setupNotificationHandler();
  }, []);

  useEffect(() => {
    if (!onboarded) return;
    void syncReminders(reminders, texts).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarded, reminders, texts.title, texts.morning, texts.day, texts.channel]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null | undefined) => {
      const url = response?.notification.request.content.data?.url;
      if (typeof url === 'string' && onboarded) {
        router.push(url as never);
        Notifications.clearLastNotificationResponse();
      }
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [onboarded]);

  return null;
}
