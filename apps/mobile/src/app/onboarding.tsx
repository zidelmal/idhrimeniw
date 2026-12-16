import { useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import { CurrencyPicker } from '@/components/pickers';
import { Button, Screen, Txt } from '@/components/ui';
import { setSetting } from '@/db/repo';
import { useApp } from '@/providers/app-provider';

export default function Onboarding() {
  const db = useSQLiteContext();
  const { t, settings } = useApp();
  const [currency, setCurrency] = useState(settings.mainCurrency);

  const go = async () => {
    await setSetting(db, 'mainCurrency', currency);
    await setSetting(db, 'onboarded', true);
  };

  return (
    <Screen>
      <Txt variant="largeTitle">IdhrimenIw</Txt>
      <Txt variant="title">{t('ob.title')}</Txt>
      <Txt color="textSecondary">{t('ob.body')}</Txt>
      <CurrencyPicker value={currency} onChange={setCurrency} label={t('set.mainCurrency')} />
      <Button label={t('ob.continue')} onPress={go} />
    </Screen>
  );
}
