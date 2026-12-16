import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

/** Blocks the UI behind biometrics / device passcode when "App lock" is on. Nothing is sent anywhere. */
export function LockGate({ children }: { children: ReactNode }) {
  const { settings, t } = useApp();
  const theme = useTheme();
  const enabled = settings.lockEnabled;
  const [locked, setLocked] = useState(enabled);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: t('lock.reason') });
      if (res.success) setLocked(false);
    } finally {
      prompting.current = false;
    }
  }, [t]);

  useEffect(() => {
    if (enabled && locked) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') setLocked(true);
      if (s === 'active' && locked) void unlock();
    });
    return () => sub.remove();
  }, [enabled, locked, unlock]);

  if (enabled && locked) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
        <Txt style={{ fontSize: 48 }}>🔒</Txt>
        <Txt variant="title">{t('lock.title')}</Txt>
        <Button label={t('lock.unlock')} onPress={unlock} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }
  return <>{children}</>;
}
