import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AutoRates } from '@/components/auto-rates';
import { DialogHost } from '@/components/dialog-host';
import { LockGate } from '@/components/lock-gate';
import { ToastHost } from '@/components/toast-host';
import { RemindersSync } from '@/components/reminders-sync';
import { Colors } from '@/constants/theme';
import { migrate } from '@/db/schema';
import { AppProvider, useApp } from '@/providers/app-provider';

function Screens() {
  const { t, settings } = useApp();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: c.background, card: c.card, text: c.text, border: c.border, primary: c.accent } };
  const modal = { presentation: 'modal' as const, headerShown: true, headerBackButtonDisplayMode: 'minimal' as const };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <LockGate>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={settings.onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="account-detail/[id]" options={{ headerShown: true }} />
            <Stack.Screen name="account/[id]" options={{ ...modal, title: t('account.edit') }} />
            <Stack.Screen name="transaction/[id]" options={{ ...modal, title: t('op.edit') }} />
            <Stack.Screen name="transfer/[id]" options={{ ...modal, title: t('tr.edit') }} />
            <Stack.Screen name="categories/index" options={{ headerShown: true, title: t('cat.manage') }} />
            <Stack.Screen name="categories/[id]" options={{ ...modal, title: t('cat.edit') }} />
            <Stack.Screen name="rates" options={{ headerShown: true, title: t('rates.title') }} />
            <Stack.Screen name="converter" options={{ headerShown: true, title: t('conv.title') }} />
            <Stack.Screen name="import" options={{ headerShown: true, title: t('imp.title') }} />
            <Stack.Screen name="reminders" options={{ headerShown: true, title: t('rem.title') }} />
            <Stack.Screen name="backup" options={{ headerShown: true, title: t('bk.title') }} />
          </Stack.Protected>
          <Stack.Protected guard={!settings.onboarded}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
        </Stack>
      </LockGate>
      <AutoRates />
      <RemindersSync />
      <DialogHost />
      <ToastHost />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName="idhrimeniw.db" onInit={migrate}>
        <AppProvider>
          <Screens />
        </AppProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
