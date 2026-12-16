import { Tabs } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

type IconName = 'home' | 'list' | 'chart' | 'wallet' | 'settings';

/** Simple line icons (24x24 grid), tinted with the tab's colour. */
function TabIcon({ name, color }: { name: IconName; color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {name === 'home' && (
        <>
          <Path d="M3 11l9-8 9 8" />
          <Path d="M5 10v10h14V10" />
          <Path d="M10 20v-6h4v6" />
        </>
      )}
      {name === 'list' && (
        <>
          <Path d="M8 6h13M8 12h13M8 18h13" />
          <Circle cx={3.5} cy={6} r={0.5} />
          <Circle cx={3.5} cy={12} r={0.5} />
          <Circle cx={3.5} cy={18} r={0.5} />
        </>
      )}
      {name === 'chart' && (
        <>
          <Path d="M21 12A9 9 0 1 1 12 3v9z" />
          <Path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
        </>
      )}
      {name === 'wallet' && (
        <>
          <Rect x={2} y={5} width={20} height={14} rx={3} />
          <Path d="M2 10h20" />
          <Path d="M6 15h4" />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx={12} cy={12} r={3} />
          <Path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
        </>
      )}
    </Svg>
  );
}

/** Web build: a regular bottom tab bar that fits 5 tabs at any width (the native tab bar is a floating pill). */
export default function TabsLayout() {
  const theme = useTheme();
  const { t } = useApp();
  const icon = (name: IconName) =>
    function Icon({ color }: { color: unknown }) {
      return <TabIcon name={name} color={String(color)} />;
    };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarStyle: { backgroundColor: theme.card, borderTopColor: theme.border },
        tabBarLabelStyle: { fontSize: 11 },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tab.home'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="operations" options={{ title: t('tab.operations'), tabBarIcon: icon('list') }} />
      <Tabs.Screen name="stats" options={{ title: t('tab.stats'), tabBarIcon: icon('chart') }} />
      <Tabs.Screen name="accounts" options={{ title: t('tab.accounts'), tabBarIcon: icon('wallet') }} />
      <Tabs.Screen name="settings" options={{ title: t('tab.settings'), tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
