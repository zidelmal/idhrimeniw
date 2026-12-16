import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { categoryLabel, IconBadge } from '@/components/pickers';
import { Button, Card, Divider, Row, Screen, Section, Txt } from '@/components/ui';
import { useCategories } from '@/db/hooks';
import { useApp } from '@/providers/app-provider';

export default function Categories() {
  const { t } = useApp();
  const { data } = useCategories(true);
  const list = data ?? [];

  const block = (kind: 'expense' | 'income') => (
    <Section title={t(kind === 'expense' ? 'cat.expense' : 'cat.income')}>
      <Card style={{ paddingVertical: 4 }}>
        {list.filter((c) => c.kind === kind).map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <Row
              title={categoryLabel(c, t)}
              subtitle={c.archived ? t('account.archived') : c.isDefault ? t('cat.builtIn') : undefined}
              left={<IconBadge icon={c.icon} iconType={c.iconType} color={c.color} />}
              right={<Txt color="textSecondary">›</Txt>}
              onPress={() => router.push(`/categories/${c.id}`)}
            />
          </View>
        ))}
      </Card>
    </Section>
  );

  return (
    <Screen style={{ paddingTop: 12 }}>
      <Stack.Screen options={{ title: t('cat.manage') }} />
      <Button label={`＋ ${t('cat.new')}`} onPress={() => router.push('/categories/new')} />
      {block('expense')}
      {block('income')}
    </Screen>
  );
}
