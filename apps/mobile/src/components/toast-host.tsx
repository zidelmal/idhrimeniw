import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { showError } from '@/lib/errors';
import { useApp } from '@/providers/app-provider';
import { registerToastHost, type Toast } from '@/lib/toast';

/** Renders the message requested through lib/toast, above the tab bar, and hides it after a few seconds. */
export function ToastHost() {
  const { t } = useApp();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    registerToastHost((next) => {
      if (timer.current) clearTimeout(timer.current);
      setToast(next);
      if (next) timer.current = setTimeout(() => setToast(null), next.durationMs);
    });
    return () => {
      registerToastHost(null);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!toast) return null;
  const act = () => {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
    void Promise.resolve(toast.onAction?.()).catch((e) => showError(t('common.error'), e));
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 96, paddingHorizontal: Spacing.three, alignItems: 'center' }}>
      <View
        accessibilityLiveRegion="polite"
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, maxWidth: 560, width: '100%', paddingLeft: Spacing.three, paddingRight: Spacing.two, paddingVertical: 6, minHeight: 52, borderRadius: Radius.md, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
        <Txt style={{ flex: 1 }}>{toast.message}</Txt>
        {toast.actionLabel ? (
          <Pressable accessibilityRole="button" onPress={act} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Txt style={{ color: theme.accent, fontWeight: '700' }}>{toast.actionLabel}</Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
