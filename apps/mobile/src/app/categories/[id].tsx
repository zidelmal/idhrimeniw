import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { goBack } from '@/lib/nav';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ColorPicker, EmojiPicker, FormActions, IconBadge } from '@/components/pickers';
import { Button, Field, Screen, Segmented, Txt } from '@/components/ui';
import { createCategory, deleteCategory, listCategories, setCategoryArchived, updateCategory } from '@/db/repo';
import type { CategoryKind } from '@/db/types';
import { confirm, showError } from '@/lib/errors';
import { useApp } from '@/providers/app-provider';

/** Picks a photo and shrinks it to a tiny square data-URI so it stays inside the DB and backups. */
async function pickImageIcon(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets[0]) return null;
  const ctx = ImageManipulator.ImageManipulator.manipulate(res.assets[0].uri);
  const ref = await ctx.resize({ width: 96, height: 96 }).renderAsync();
  const out = await ref.saveAsync({ base64: true, format: ImageManipulator.SaveFormat.PNG });
  return out.base64 ? `data:image/png;base64,${out.base64}` : null;
}

export default function CategoryForm() {
  const db = useSQLiteContext();
  const { t } = useApp();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';

  const [name, setName] = useState('');
  const [builtIn, setBuiltIn] = useState(false);
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [iconType, setIconType] = useState<'emoji' | 'image'>('emoji');
  const [icon, setIcon] = useState('🏷️');
  const [color, setColor] = useState('#157A44');
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(isNew);

  useEffect(() => {
    if (isNew) return;
    void (async () => {
      const c = (await listCategories(db, true)).find((x) => x.id === id);
      if (!c) return goBack();
      setName(c.name ?? t((c.nameKey ?? 'cat.other') as never));
      setBuiltIn(c.isDefault); setKind(c.kind); setIconType(c.iconType); setIcon(c.icon); setColor(c.color); setArchived(c.archived);
      setLoaded(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, id, isNew]);

  if (!loaded) return null;

  const save = async () => {
    if (!builtIn && !name.trim()) return setError(t('cat.nameRequired'));
    try {
      if (isNew) await createCategory(db, { name, kind, iconType, icon, color });
      else await updateCategory(db, id, { name, iconType, icon, color });
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  const remove = async () => {
    if (!(await confirm(t('cat.deleteConfirm'), t('common.delete'), t('common.cancel')))) return;
    try {
      await deleteCategory(db, id);
      goBack();
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  return (
    <Screen style={{ paddingTop: 16 }}>
      <Stack.Screen options={{ title: isNew ? t('cat.new') : t('cat.edit') }} />
      <View style={{ alignItems: 'center' }}><IconBadge icon={icon} iconType={iconType} color={color} size={72} /></View>
      <Field label={t('common.name')} value={name} onChangeText={setName} editable={!builtIn} error={error} autoFocus={isNew} />
      {isNew ? (
        <Segmented value={kind} onChange={setKind} options={[{ value: 'expense', label: t('cat.expense') }, { value: 'income', label: t('cat.income') }]} />
      ) : null}
      <Txt variant="caption" color="textSecondary">{t('cat.icon')}</Txt>
      <EmojiPicker value={iconType === 'emoji' ? icon : ''} onChange={(e) => { setIcon(e); setIconType('emoji'); }} />
      <Button
        label={t('cat.pickImage')}
        variant="secondary"
        onPress={async () => {
          try {
            const uri = await pickImageIcon();
            if (uri) { setIcon(uri); setIconType('image'); }
          } catch (e) {
            showError(t('common.error'), e);
          }
        }}
      />
      <ColorPicker value={color} onChange={setColor} />
      <FormActions onSave={save} onCancel={() => goBack()} onDelete={isNew || builtIn ? undefined : remove} />
      {!isNew ? (
        <Button
          label={archived ? t('account.unarchive') : t('account.archive')}
          variant="secondary"
          onPress={async () => { await setCategoryArchived(db, id, !archived); goBack(); }}
        />
      ) : null}
    </Screen>
  );
}
