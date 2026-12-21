import { Pressable, View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

export type CurrencyShare = {
  currency: string;
  /** Balance in the currency itself (minor units). */
  native: number;
  /** The same balance in the main currency, or null when no rate is known. */
  converted: number | null;
};

const PALETTE = ['#0F5C99', '#157A44', '#F6C445', '#8E5BD0', '#E0602B', '#2AA7B8'];

/** Where the money is: one bar split by currency, then the real amount of each currency and its equivalent. */
export function CurrencyBreakdown({ items, main, expanded, onToggle }: { items: CurrencyShare[]; main: string; expanded: boolean; onToggle: () => void }) {
  const { t, amount: money } = useApp();
  const theme = useTheme();
  const positive = items.map((i) => Math.max(0, i.converted ?? 0));
  const total = positive.reduce((a, b) => a + b, 0);
  return (
    <Card style={{ gap: 8, paddingVertical: 10 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onToggle} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt variant="caption" color="textSecondary">{t('home.byCurrency')} · {items.map((i) => i.currency).join(', ')}</Txt>
        <Txt variant="caption" color="accent">{expanded ? t('home.hideDetails') : t('home.showDetails')}</Txt>
      </Pressable>
      <View style={{ flexDirection: 'row', height: expanded ? 10 : 5, borderRadius: 5, overflow: 'hidden', backgroundColor: theme.backgroundElement }}>
        {items.map((it, i) => (positive[i] > 0 && total > 0 ? <View key={it.currency} style={{ flex: positive[i], backgroundColor: PALETTE[i % PALETTE.length] }} /> : null))}
      </View>
      {expanded ? items.map((it, i) => (
        <View key={it.currency} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PALETTE[i % PALETTE.length] }} />
          <Txt style={{ fontWeight: '600', width: 44 }}>{it.currency}</Txt>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Txt variant="amount" adjustsFontSizeToFit numberOfLines={1}>{money(it.native, it.currency)}</Txt>
            {it.currency !== main ? (
              <Txt variant="caption" color="textSecondary">
                {it.converted === null ? t('cb.noRate') : `≈ ${money(it.converted, main)}${total > 0 && positive[i] > 0 ? ` · ${Math.round((positive[i] / total) * 100)} %` : ''}`}
              </Txt>
            ) : total > 0 && positive[i] > 0 ? (
              <Txt variant="caption" color="textSecondary">{Math.round((positive[i] / total) * 100)} %</Txt>
            ) : null}
          </View>
        </View>
      )) : null}
    </Card>
  );
}
