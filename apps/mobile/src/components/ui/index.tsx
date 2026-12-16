import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddFab } from '@/components/add-fab';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Variant = 'largeTitle' | 'title' | 'headline' | 'body' | 'caption' | 'amount';

const VARIANTS: Record<Variant, TextStyle> = {
  largeTitle: { fontSize: 34, lineHeight: 40, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  amount: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
};

export function Txt({ variant = 'body', color = 'text', style, ...rest }: TextProps & { variant?: Variant; color?: ThemeColor }) {
  const theme = useTheme();
  return <Text {...rest} style={[VARIANTS[variant], { color: theme[color] }, style]} />;
}

/** Scrollable screen with safe-area padding. `tabs` adds room for the bottom tab bar. */
export function Screen({ children, tabs = false, fab = false, scroll = true, style }: { children: ReactNode; tabs?: boolean; /** Show the floating "new operation" button. */ fab?: boolean | 'account'; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const content = [styles.content, { paddingTop: insets.top + Spacing.three, paddingBottom: insets.bottom + (tabs ? 96 : Spacing.five) }, style];
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: theme.background }, ...content]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never">
        {children}
      </ScrollView>
      {fab === 'account' ? <AddFab href="/account/new" /> : fab ? <AddFab /> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>;
}

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: Spacing.two }}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          {title ? <Txt variant="headline">{title}</Txt> : <View />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Button({
  label, onPress, variant = 'primary', disabled, loading, style,
}: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const bg = variant === 'primary' ? theme.accent : variant === 'danger' ? theme.negative : variant === 'secondary' ? theme.backgroundElement : 'transparent';
  const fg = variant === 'primary' ? theme.onAccent : variant === 'danger' ? '#fff' : variant === 'secondary' ? theme.text : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, error, style, right, ...input }: TextInputProps & { label: string; hint?: string; error?: string | null; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      <Txt variant="caption" color="textSecondary">{label}</Txt>
      <View>
        <TextInput
          placeholderTextColor={theme.textSecondary}
          {...input}
          style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: error ? theme.negative : theme.border }, right ? { paddingRight: 56 } : null, style]}
        />
        {right ? <View style={{ position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' }}>{right}</View> : null}
      </View>
      {error ? <Txt variant="caption" style={{ color: theme.negative }}>{error}</Txt> : hint ? <Txt variant="caption" color="textSecondary">{hint}</Txt> : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundElement }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && { backgroundColor: theme.card }]}>
            <Text numberOfLines={1} style={{ color: selected ? theme.text : theme.textSecondary, fontWeight: selected ? '600' : '500', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress, left, accessibilityLabel }: { label: string; selected?: boolean; onPress?: () => void; left?: ReactNode; accessibilityLabel?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? theme.accent : theme.backgroundElement }]}>
      {left}
      <Text style={{ color: selected ? theme.onAccent : theme.text, fontWeight: '500', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ title, subtitle, left, right, onPress, style }: { title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const body = (
    <View style={[styles.row, style]}>
      {left}
      <View style={{ flex: 1 }}>
        <Txt variant="body" numberOfLines={1} style={{ fontWeight: '500' }}>{title}</Txt>
        {subtitle ? <Txt variant="caption" color="textSecondary" numberOfLines={1}>{subtitle}</Txt> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? theme.backgroundElement : 'transparent' })}>
      {body}
    </Pressable>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />;
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Txt variant="headline" style={{ textAlign: 'center' }}>{title}</Txt>
      {body ? <Txt color="textSecondary" style={{ textAlign: 'center' }}>{body}</Txt> : null}
      {action}
    </View>
  );
}

export function Banner({ text, tone = 'warning', action }: { text: string; tone?: 'warning' | 'error'; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: theme.backgroundElement, borderColor: tone === 'error' ? theme.negative : theme.border }]}>
      <Txt variant="caption">{text}</Txt>
      {action}
    </View>
  );
}

export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Txt variant="largeTitle" style={{ flex: 1 }} numberOfLines={1}>{title}</Txt>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three, gap: Spacing.three, maxWidth: 800, width: '100%', alignSelf: 'center' },
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  button: { minHeight: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three },
  input: { minHeight: 48, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
  segmented: { flexDirection: 'row', borderRadius: Radius.md, padding: 3 },
  segment: { flex: 1, minHeight: 38, borderRadius: Radius.md - 3, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: Radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 10, paddingHorizontal: Spacing.one },
  empty: { alignItems: 'center', gap: Spacing.two, padding: Spacing.five },
  banner: { borderRadius: Radius.md, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
