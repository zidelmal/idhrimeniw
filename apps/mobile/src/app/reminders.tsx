import { useEffect, useState } from 'react';
import { AppState, Pressable, Switch, View } from 'react-native';

import { Popup } from '@/components/pickers';
import { Button, Card, Divider, Screen, Section, Txt } from '@/components/ui';
import { cleanReminders, freeTime, PRESET_REMINDERS, shiftTime, type Reminder } from '@/engine/reminders';
import { useTheme } from '@/hooks/use-theme';
import { getPermission, openSystemSettings, requestPermission, type PermissionState } from '@/lib/reminders';
import { useApp } from '@/providers/app-provider';

const newId = () => `r${Math.random().toString(36).slice(2, 9)}`;

export default function Reminders() {
  const { t, settings, update } = useApp();
  const theme = useTheme();
  const list = cleanReminders(settings.reminders);
  const [permission, setPermission] = useState<PermissionState>('undetermined');
  const [editing, setEditing] = useState<string | null>(null);
  const editingReminder = list.find((r) => r.id === editing) ?? null;

  useEffect(() => {
    const refresh = () => void getPermission().then(setPermission);
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, []);

  const save = (next: Reminder[]) => update('reminders', cleanReminders(next));
  // Asking only when the user turns a reminder on, never at launch.
  const ensurePermission = async () => {
    if (permission === 'granted' || permission === 'unsupported') return;
    setPermission(await requestPermission(t('rem.channel')));
  };
  const add = async (r: Reminder[]) => {
    await ensurePermission();
    await save([...list, ...r]);
  };

  return (
    <Screen>
      <Txt color="textSecondary">{t('rem.intro')}</Txt>

      {permission === 'unsupported' ? (
        <Card><Txt color="textSecondary">{t('rem.unsupported')}</Txt></Card>
      ) : null}
      {permission === 'denied' && list.some((r) => r.on) ? (
        <Card>
          <Txt>{t('rem.denied')}</Txt>
          <Button label={t('rem.openSettings')} variant="secondary" onPress={() => void openSystemSettings()} />
        </Card>
      ) : null}

      <Section title={t('rem.title')}>
        {list.length === 0 ? (
          <Card>
            <Txt color="textSecondary">{t('rem.empty')}</Txt>
            <Button label={t('rem.preset')} onPress={() => void add(PRESET_REMINDERS.map((r) => ({ ...r, id: newId() })))} />
          </Card>
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {list.map((r, i) => (
              <View key={r.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('rem.changeTime')} onPress={() => setEditing(r.id)} style={{ flex: 1 }}>
                    <Txt style={{ fontSize: 28, fontWeight: '600', opacity: r.on ? 1 : 0.45 }}>{r.time}</Txt>
                    <Txt variant="caption" color="textSecondary">{Number(r.time.slice(0, 2)) < 12 ? t('rem.morning') : t('rem.evening')}</Txt>
                  </Pressable>
                  <Switch
                    value={r.on}
                    onValueChange={async (on) => { if (on) await ensurePermission(); await save(list.map((x) => (x.id === r.id ? { ...x, on } : x))); }}
                    trackColor={{ true: theme.accent }}
                  />
                  <Pressable accessibilityRole="button" accessibilityLabel={t('common.delete')} hitSlop={10} onPress={() => void save(list.filter((x) => x.id !== r.id))}>
                    <Txt color="negative" style={{ fontSize: 18 }}>✕</Txt>
                  </Pressable>
                </View>
              </View>
            ))}
          </Card>
        )}
        {list.length > 0 && list.length < 8 ? (
          <Button label={t('rem.add')} variant="secondary" onPress={() => void add([{ id: newId(), time: freeTime(list), on: true }])} />
        ) : null}
      </Section>

      <Txt variant="caption" color="textSecondary">{t('rem.privacy')}</Txt>

      <TimePopup
        reminder={editingReminder}
        onClose={() => setEditing(null)}
        onChange={(time) => editingReminder && void save(list.map((x) => (x.id === editingReminder.id ? { ...x, time } : x)))}
        taken={list.filter((x) => x.id !== editing).map((x) => x.time)}
      />
    </Screen>
  );
}

/** Hour and minute with big plus/minus buttons: no native time picker, same look everywhere. */
function TimePopup({ reminder, onClose, onChange, taken }: { reminder: Reminder | null; onClose: () => void; onChange: (time: string) => void; taken: string[] }) {
  const { t } = useApp();
  const time = reminder?.time ?? '20:30';
  const step = (minutes: number) => {
    let next = shiftTime(time, minutes);
    for (let i = 0; i < 1440 && taken.includes(next); i++) next = shiftTime(next, minutes);
    onChange(next);
  };
  return (
    <Popup visible={reminder !== null} onClose={onClose} title={t('rem.changeTime')} footer={<Button label={t('common.done')} onPress={onClose} style={{ flex: 1 }} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, paddingVertical: 8 }}>
        <Stepper label={t('rem.hour')} text={time.slice(0, 2)} onStep={(d) => step(d * 60)} />
        <Txt style={{ fontSize: 40, fontWeight: '600' }}>:</Txt>
        <Stepper label={t('rem.minute')} text={time.slice(3)} onStep={(d) => step(d * 5)} />
      </View>
    </Popup>
  );
}

function Stepper({ label, text, onStep }: { label: string; text: string; onStep: (direction: 1 | -1) => void }) {
  const theme = useTheme();
  const button = { width: 64, height: 44, borderRadius: 12, backgroundColor: theme.backgroundElement, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} +`} onPress={() => onStep(1)} style={button}>
        <Txt style={{ fontSize: 22 }}>＋</Txt>
      </Pressable>
      <Txt style={{ fontSize: 40, fontWeight: '600' }}>{text}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} −`} onPress={() => onStep(-1)} style={button}>
        <Txt style={{ fontSize: 22 }}>－</Txt>
      </Pressable>
    </View>
  );
}
