import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Popup } from '@/components/pickers';
import { Txt } from '@/components/ui';
import { canGoNext, changeGranularity, currentPeriod, isCurrent, periodLabel, shiftPeriod, type Granularity, type Period } from '@/engine/period';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

function Arrow({ dir, disabled, onPress, label }: { dir: 'left' | 'right'; disabled?: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <Path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </Svg>
    </Pressable>
  );
}

/**
 * One line: previous, the period's title (tap to return to today), next, and a small chip that opens a popup to
 * switch between day, week, month, year and all.
 */
export function PeriodBar({ value, onChange, allowAll = true }: { value: Period; onChange: (p: Period) => void; allowAll?: boolean }) {
  const { t, locale } = useApp();
  const theme = useTheme();
  const today = todayISO();
  const [picking, setPicking] = useState(false);
  const options: { value: Granularity; label: string }[] = [
    { value: 'day', label: t('per.day') },
    { value: 'week', label: t('per.week') },
    { value: 'month', label: t('per.month') },
    { value: 'year', label: t('per.year') },
    ...(allowAll ? [{ value: 'all' as const, label: t('per.all') }] : []),
  ];
  const title = value.g === 'all' ? t('per.all') : periodLabel(value, locale);
  const current = options.find((o) => o.value === value.g)?.label ?? '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Arrow dir="left" label="Previous" disabled={value.g === 'all'} onPress={() => onChange(shiftPeriod(value, -1))} />
      <Pressable accessibilityRole="button" accessibilityLabel={t('per.today')} disabled={isCurrent(value, today)} onPress={() => onChange(currentPeriod(value.g, today))} style={{ flex: 1, alignItems: 'center' }}>
        <Txt variant="headline" numberOfLines={1} adjustsFontSizeToFit>{title}</Txt>
      </Pressable>
      <Arrow dir="right" label="Next" disabled={!canGoNext(value, today)} onPress={() => onChange(shiftPeriod(value, 1))} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('per.granularity')}
        onPress={() => setPicking(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 36, borderRadius: 999, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
        <Txt variant="caption" style={{ fontWeight: '600' }}>{current}</Txt>
        <Txt variant="caption" color="textSecondary">▾</Txt>
      </Pressable>
      <Popup visible={picking} onClose={() => setPicking(false)} title={t('per.granularity')}>
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: value.g === o.value }}
            onPress={() => { onChange(changeGranularity(value, o.value, today)); setPicking(false); }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14 }}>
            <Txt style={{ fontWeight: value.g === o.value ? '700' : '400' }}>{o.label}</Txt>
            {value.g === o.value ? <Txt color="accent">✓</Txt> : null}
          </Pressable>
        ))}
      </Popup>
    </View>
  );
}
