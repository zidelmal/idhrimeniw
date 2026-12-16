import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isValidISODate, todayISO } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';

const pad = (n: number) => String(n).padStart(2, '0');

/** Month-grid date picker in a modal (same look and behaviour on iOS, Android and web). */
export function CalendarModal({ visible, value, onSelect, onClose }: { visible: boolean; value: string; onSelect: (iso: string) => void; onClose: () => void }) {
  const theme = useTheme();
  const { locale, t } = useApp();
  const selected = isValidISODate(value) ? value : todayISO();
  const [cursor, setCursor] = useState(() => ({ y: Number(selected.slice(0, 4)), m: Number(selected.slice(5, 7)) - 1 }));
  const today = todayISO();
  const [choosing, setChoosing] = useState(false);
  // Each time the window opens it starts on the month of the selected date, showing the days.
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setCursor({ y: Number(selected.slice(0, 4)), m: Number(selected.slice(5, 7)) - 1 });
      setChoosing(false);
    }
  }
  const [width, setWidth] = useState(0);
  // Header row + six week rows: the same height for every month (and for the month chooser), so the window never jumps.
  const bodyHeight = (width / 7) * 7;

  const monthLabel = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(cursor.y, cursor.m, 1)), [locale, cursor]);
  // Monday-first week header, localised (2024-01-01 was a Monday).
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i))), [locale]);
  const cells = useMemo(() => {
    const lead = (new Date(cursor.y, cursor.m, 1).getDay() + 6) % 7;
    const days = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const filled = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    return [...filled, ...Array<null>(42 - filled.length).fill(null)];
  }, [cursor]);

  const monthNames = useMemo(() => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2024, i, 1))), [locale]);
  const shiftYear = (delta: number) => setCursor((c) => ({ ...c, y: c.y + delta }));
  const shift = (delta: number) => setCursor((c) => {
    const d = new Date(c.y, c.m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const iso = (day: number) => `${cursor.y}-${pad(cursor.m + 1)}-${pad(day)}`;
  const pick = (s: string) => { onSelect(s); onClose(); };

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.box, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="‹" onPress={() => (choosing ? shiftYear(-1) : shift(-1))} style={styles.nav}><Text style={{ color: theme.text, fontSize: 22 }}>‹</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={monthLabel} onPress={() => setChoosing((v) => !v)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Txt variant="headline" style={{ textTransform: 'capitalize' }}>{choosing ? String(cursor.y) : monthLabel}</Txt>
              <Txt color="accent">{choosing ? '▴' : '▾'}</Txt>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="›" onPress={() => (choosing ? shiftYear(1) : shift(1))} style={styles.nav}><Text style={{ color: theme.text, fontSize: 22 }}>›</Text></Pressable>
          </View>
          <View style={{ height: bodyHeight || undefined }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {choosing ? (
            <View style={styles.months}>
              {monthNames.map((name, m) => {
                const on = m === cursor.m;
                return (
                  <Pressable key={m} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setCursor((c) => ({ ...c, m })); setChoosing(false); }} style={styles.monthCell}>
                    <View style={[styles.monthPill, on && { backgroundColor: theme.accent }]}>
                      <Text style={{ color: on ? theme.onAccent : theme.text, fontWeight: on ? '700' : '400', textTransform: 'capitalize' }}>{name}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
          <View style={styles.grid}>
            {weekdays.map((w, i) => (
              <View key={`w${i}`} style={styles.cell}><Txt variant="caption" color="textSecondary">{w}</Txt></View>
            ))}
            {cells.map((day, i) => {
              if (day === null) return <View key={`e${i}`} style={styles.cell} />;
              const d = iso(day);
              const isSel = d === selected;
              const isToday = d === today;
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: isSel }} onPress={() => pick(d)} style={styles.cell}>
                  <View style={[styles.day, isSel && { backgroundColor: theme.accent }, !isSel && isToday && { borderColor: theme.accent, borderWidth: 1.5 }]}>
                    <Text style={{ color: isSel ? theme.onAccent : theme.text, fontWeight: isSel || isToday ? '700' : '400' }}>{day}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          )}
          </View>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <Button label={t('common.today')} variant="secondary" onPress={() => pick(today)} style={{ flex: 1 }} />
            <Button label={t('common.cancel')} variant="ghost" onPress={onClose} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  box: { width: '100%', maxWidth: 380, borderRadius: 20, borderWidth: 1, padding: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  months: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: { width: '33.33%', height: '25%', alignItems: 'center', justifyContent: 'center' },
  monthPill: { width: '85%', height: '70%', borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  day: { width: '84%', aspectRatio: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
