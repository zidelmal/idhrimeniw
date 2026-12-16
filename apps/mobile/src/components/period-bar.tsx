import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Txt } from '@/components/ui';
import { canGoNext, changeGranularity, currentPeriod, periodLabel, shiftPeriod, type Granularity, type Period } from '@/engine/period';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

const ORDER: Granularity[] = ['day', 'week', 'month', 'year', 'all'];

function Arrow({ dir, disabled, onPress, label }: { dir: 'left' | 'right'; disabled?: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={8} style={{ width: 32, height: 40, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <Path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </Svg>
    </Pressable>
  );
}

/**
 * A single line: previous, a row of one-letter granularities where the chosen one widens to show the period itself
 * (tap it to come back to today), next. Changing granularity takes one tap.
 */
export function PeriodBar({ value, onChange, allowAll = true }: { value: Period; onChange: (p: Period) => void; allowAll?: boolean }) {
  const { t, locale } = useApp();
  const theme = useTheme();
  const today = todayISO();
  const options = allowAll ? ORDER : ORDER.filter((g) => g !== 'all');

  const activeLabel = (): string => {
    if (value.g === 'all') return t('per.all');
    if (value.g === 'day') return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${value.anchor}T12:00:00`));
    return periodLabel(value, locale);
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Arrow dir="left" label="Previous" disabled={value.g === 'all'} onPress={() => onChange(shiftPeriod(value, -1))} />
      <View style={{ flex: 1, flexDirection: 'row', height: 40, padding: 3, gap: 2, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
        {options.map((g) => {
          const on = g === value.g;
          return (
            <Pressable
              key={g}
              accessibilityRole="button"
              accessibilityLabel={t(`per.${g}`)}
              accessibilityHint={on ? t('per.today') : undefined}
              accessibilityState={{ selected: on }}
              onPress={() => (on ? onChange(currentPeriod(g, today)) : onChange(changeGranularity(value, g, today)))}
              style={[
                { alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
                on ? { flex: 1, backgroundColor: theme.accent, paddingHorizontal: 6 } : { width: 34 },
              ]}>
              <Txt numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 14, fontWeight: on ? '600' : '500', color: on ? theme.onAccent : theme.textSecondary }}>
                {on ? activeLabel() : t(`per.s.${g}`)}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Arrow dir="right" label="Next" disabled={!canGoNext(value, today)} onPress={() => onChange(shiftPeriod(value, 1))} />
    </View>
  );
}
