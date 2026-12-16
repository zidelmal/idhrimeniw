import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

/**
 * Floating "new operation" button, pinned just above the tab bar on the main tabs.
 * It sits at the bottom of the screen area: the tab bar is outside it, or already counted in the safe-area inset.
 */
export function AddFab({ href = '/transaction/new', label }: { href?: '/transaction/new' | '/account/new'; label?: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? (href === '/account/new' ? t('account.new') : t('op.new'))}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.fab,
        { backgroundColor: theme.accent, bottom: insets.bottom + 16, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
      ]}>
      <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={theme.onAccent} strokeWidth={2.6} strokeLinecap="round">
        <Path d="M12 5v14M5 12h14" />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
