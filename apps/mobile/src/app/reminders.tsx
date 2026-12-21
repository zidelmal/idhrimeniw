import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Platform, Pressable, ScrollView, Switch, View } from 'react-native';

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
                    <Txt style={{ fontSize: 28, lineHeight: 36, fontWeight: '600', opacity: r.on ? 1 : 0.45 }}>{r.time}</Txt>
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

const ROW = 44;
const ROWS = 5;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Hour and minute on two scrolling wheels, like a phone alarm: no native time picker, same look everywhere. */
function TimePopup({ reminder, onClose, onChange, taken }: { reminder: Reminder | null; onClose: () => void; onChange: (time: string) => void; taken: string[] }) {
  const { t } = useApp();
  const time = reminder?.time ?? '20:30';
  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3));
  const pick = (h: number, m: number) => {
    let next = `${pad2(h)}:${pad2(m)}`;
    for (let i = 0; i < 1440 && taken.includes(next); i++) next = shiftTime(next, 1);
    if (next !== time) onChange(next);
  };
  return (
    <Popup visible={reminder !== null} onClose={onClose} title={t('rem.changeTime')} footer={<Button label={t('common.done')} onPress={onClose} style={{ flex: 1 }} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
        <Wheel label={t('rem.hour')} count={24} value={hour} onSelect={(h) => pick(h, minute)} />
        <Txt style={{ fontSize: 32, lineHeight: 40, fontWeight: '600' }}>:</Txt>
        <Wheel label={t('rem.minute')} count={60} value={minute} onSelect={(m) => pick(hour, m)} />
      </View>
    </Popup>
  );
}

function Wheel({ label, count, value, onSelect }: { label: string; count: number; value: number; onSelect: (value: number) => void }) {
  const theme = useTheme();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const settled = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const settle = (y: number) => {
    const index = Math.max(0, Math.min(count - 1, Math.round(y / ROW)));
    ref.current?.scrollTo({ y: index * ROW, animated: true });
    if (index !== settled.current) {
      settled.current = index;
      onSelect(index);
    }
  };
  // Follows the value when it changes from outside (a time already used moves on to the next free one).
  useEffect(() => {
    if (value !== settled.current) {
      settled.current = value;
      ref.current?.scrollTo({ y: value * ROW, animated: true });
    }
  }, [value]);
  useEffect(() => {
    ref.current?.scrollTo({ y: value * ROW, animated: false });
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ width: 88, height: ROW * ROWS }} accessibilityLabel={label}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: ROW * 2, height: ROW, borderRadius: 12, backgroundColor: theme.backgroundElement }} />
      <ScrollView
        ref={ref}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        scrollEventThrottle={32}
        contentOffset={{ x: 0, y: value * ROW }}
        contentContainerStyle={{ paddingVertical: ROW * 2 }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={(e) => { if (Platform.OS === 'ios') settle(e.nativeEvent.contentOffset.y); }}
        onScroll={(e) => {
          if (Platform.OS !== 'web') return;
          const y = e.nativeEvent.contentOffset.y;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => settle(y), 120);
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <Pressable key={i} accessibilityRole="button" onPress={() => settle(i * ROW)} style={{ height: ROW, alignItems: 'center', justifyContent: 'center' }}>
            <Txt style={{ fontSize: 28, lineHeight: 36, fontWeight: i === value ? '700' : '400', opacity: i === value ? 1 : 0.4, fontVariant: ['tabular-nums'] }}>{pad2(i)}</Txt>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
