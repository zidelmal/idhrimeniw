import { View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

/** Expenses, income and balance of what is on screen, always visible at the top of a list or chart. */
export function TotalsStrip({ expense, income, net, currency }: { expense: number; income: number; net: number; currency: string }) {
  const { t, money } = useApp();
  const theme = useTheme();
  const cell = (label: string, value: number, color: string, align: 'flex-start' | 'center' | 'flex-end') => (
    <View style={{ flex: 1, alignItems: align }}>
      <Txt variant="caption" color="textSecondary" numberOfLines={1}>{label}</Txt>
      <Txt variant="amount" style={{ color }} adjustsFontSizeToFit numberOfLines={1}>{money(value, currency)}</Txt>
    </View>
  );
  return (
    <Card style={{ flexDirection: 'row', gap: 8, paddingVertical: 10 }}>
      {cell(t('op.expenses'), expense, theme.negative, 'flex-start')}
      {cell(t('op.income2'), income, theme.positive, 'center')}
      {cell(t('op.balance'), net, net >= 0 ? theme.positive : theme.negative, 'flex-end')}
    </Card>
  );
}
