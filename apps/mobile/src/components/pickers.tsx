import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState, type ComponentProps } from 'react';
import { FlatList, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarModal } from '@/components/calendar';
import { CalculatorModal } from '@/components/calculator';
import { Button, Chip, Field, Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { createCategory } from '@/db/repo';
import type { Account, Category, CategoryKind } from '@/db/types';
import { evaluateExpression, formatResult, isExpression } from '@/engine/calc';
import { CURRENCIES, decimalsOf, type Currency } from '@/engine/currencies';
import { useTheme } from '@/hooks/use-theme';
import { showError } from '@/lib/errors';
import { COLORS, EMOJIS } from '@/lib/emoji';
import { isValidISODate } from '@/lib/dates';
import { useApp } from '@/providers/app-provider';
import type { TranslationKey } from '@/i18n';

export function categoryLabel(c: Pick<Category, 'nameKey' | 'name'>, t: (k: TranslationKey) => string): string {
  return c.nameKey ? t(c.nameKey as TranslationKey) : (c.name ?? '');
}

/** Emoji or a (small) custom image, inside a tinted circle. */
export function IconBadge({ icon, iconType = 'emoji', color, size = 40 }: { icon: string; iconType?: 'emoji' | 'image'; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}33`, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {iconType === 'image' ? (
        <Image source={{ uri: icon }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={{ fontSize: size * 0.5 }}>{icon}</Text>
      )}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: Platform.OS === 'android' ? insets.top : Spacing.three }}>
        <View style={styles.sheetHeader}>
          <Txt variant="headline">{title}</Txt>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}>
            <Txt color="accent" style={{ fontWeight: '600' }}>✕</Txt>
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

export function CurrencyPicker({ value, onChange, label, disabled }: { value: string; onChange: (code: string) => void; label?: string; disabled?: boolean }) {
  const theme = useTheme();
  const { t, language } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const names = useMemo(() => {
    try {
      return new Intl.DisplayNames([language], { type: 'currency' });
    } catch {
      return null;
    }
  }, [language]);
  const nameOf = (code: string) => {
    try {
      return names?.of(code) ?? '';
    } catch {
      return '';
    }
  };
  const data = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CURRENCIES.filter((c) => !s || c.code.toLowerCase().includes(s) || nameOf(c.code).toLowerCase().includes(s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, names]);

  return (
    <View style={{ gap: Spacing.one }}>
      {label ? <Txt variant="caption" color="textSecondary">{label}</Txt> : null}
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[styles.select, { backgroundColor: theme.card, borderColor: theme.border, opacity: disabled ? 0.5 : 1 }]}>
        <Txt style={{ fontWeight: '600' }}>{value}</Txt>
        <Txt color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>{nameOf(value)}</Txt>
        <Txt color="textSecondary">⌄</Txt>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('common.currency')}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('common.search')}
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          style={[styles.search, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
        />
        <FlatList
          data={data}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }: { item: Currency }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onChange(item.code);
                setOpen(false);
                setQ('');
              }}
              style={[styles.currencyRow, item.code === value && { backgroundColor: theme.backgroundElement }]}>
              <Txt style={{ fontWeight: '700', width: 56 }}>{item.code}</Txt>
              <Txt color="textSecondary" style={{ flex: 1 }} numberOfLines={1}>{nameOf(item.code)}</Txt>
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

export function EmojiPicker({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {EMOJIS.map((e) => (
        <Pressable
          key={e}
          accessibilityRole="button"
          accessibilityLabel={e}
          onPress={() => onChange(e)}
          style={[styles.emojiCell, { backgroundColor: e === value ? theme.accent : theme.backgroundElement }]}>
          <Text style={{ fontSize: 22 }}>{e}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {COLORS.map((c) => (
        <Pressable
          key={c}
          accessibilityRole="button"
          accessibilityLabel={c}
          onPress={() => onChange(c)}
          style={[styles.colorCell, { backgroundColor: c, borderColor: c === value ? theme.text : 'transparent' }]}
        />
      ))}
    </View>
  );
}

/** Row of one account inside a list: icon, name, currency, and a selection mark. */
export function AccountRow({ account, mark, onPress, check }: { account: Account; mark: boolean; onPress: () => void; check: 'radio' | 'box' }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole={check === 'radio' ? 'radio' : 'checkbox'} accessibilityState={{ checked: mark, selected: mark }} onPress={onPress} style={[styles.currencyRow, { gap: Spacing.three }]}>
      <IconBadge icon={account.icon} color={account.color} size={36} />
      <View style={{ flex: 1 }}>
        <Txt numberOfLines={1} style={{ fontWeight: '500' }}>{account.name}</Txt>
        <Txt variant="caption" color="textSecondary">{account.currency}</Txt>
      </View>
      <View style={{ width: 24, height: 24, borderRadius: check === 'radio' ? 12 : 7, borderWidth: 2, borderColor: mark ? theme.accent : theme.border, backgroundColor: mark && check === 'box' ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {mark && check === 'box' ? <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={theme.onAccent} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5 9-10" /></Svg> : null}
        {mark && check === 'radio' ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.accent }} /> : null}
      </View>
    </Pressable>
  );
}

/** Compact account field: shows the chosen account, opens a popup list to change it. */
export function AccountPicker({ accounts, value, onChange, label }: { accounts: Account[]; value: string | null; onChange: (id: string) => void; label: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const current = accounts.find((a) => a.id === value);
  return (
    <View style={{ gap: Spacing.one }}>
      <Txt variant="caption" color="textSecondary">{label}</Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[styles.select, { minHeight: 44, backgroundColor: theme.card, borderColor: theme.border, justifyContent: 'space-between' }]}>
        {current ? <IconBadge icon={current.icon} color={current.color} size={28} /> : null}
        <Txt numberOfLines={1} style={{ flex: 1, fontWeight: '500' }}>{current ? `${current.name} · ${current.currency}` : '—'}</Txt>
        <Txt color="textSecondary">▾</Txt>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: Spacing.three, paddingBottom: Spacing.five, gap: Spacing.one }}>
          {accounts.map((a) => (
            <AccountRow key={a.id} account={a} check="radio" mark={a.id === value} onPress={() => { onChange(a.id); setOpen(false); }} />
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

/** Create a category without leaving the form: name, emoji, colour. It is selected right away. */
function QuickCategorySheet({ kind, visible, onClose, onCreated }: { kind: CategoryKind; visible: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const db = useSQLiteContext();
  const { t } = useApp();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🏷️');
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const close = () => { setName(''); setIcon('🏷️'); setError(null); onClose(); };
  const save = async () => {
    if (!name.trim()) return setError(t('cat.nameRequired'));
    try {
      const id = await createCategory(db, { name, kind, iconType: 'emoji', icon, color });
      setName(''); setIcon('🏷️'); setError(null);
      onCreated(id);
    } catch (e) {
      showError(t('common.error'), e);
    }
  };

  return (
    <Sheet visible={visible} onClose={close} title={t('cat.new')}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center' }}><IconBadge icon={icon} color={color} size={64} /></View>
        <Field label={t('common.name')} value={name} onChangeText={setName} error={error} autoFocus />
        <EmojiPicker value={icon} onChange={setIcon} />
        <ColorPicker value={color} onChange={setColor} />
        <Button label={t('common.save')} onPress={save} />
      </ScrollView>
    </Sheet>
  );
}

const COLLAPSED_ROWS = 3;

export function CategoryPicker({ categories, value, onChange, label, createKind }: { categories: Category[]; value: string | null; onChange: (id: string | null) => void; label: string; /** When set, shows a "+ New" chip that creates a category of this kind on the spot. */ createKind?: CategoryKind }) {
  const { t } = useApp();
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Vertical offset of each chip (index 0 is "None"), measured on an invisible copy of the full list.
  const [ys, setYs] = useState<number[]>([]);
  const items = categories.length + 1;
  const measured = ys.length === items && ys.every((v) => v >= 0);
  const rows = measured ? toRows(ys) : [];

  const chip = (c: Category) => (
    <Chip
      key={c.id}
      label={categoryLabel(c, t)}
      selected={c.id === value}
      onPress={() => onChange(c.id)}
      left={c.iconType === 'image' ? <Image source={{ uri: c.icon }} style={{ width: 18, height: 18, borderRadius: 9 }} /> : <Text>{c.icon}</Text>}
    />
  );

  // Chips on the first rows; when more are left, the last of them makes room for the "…" button.
  const fitting = measured ? rows.filter((r) => r < COLLAPSED_ROWS).length : items;
  const overflow = fitting < items;
  let visible = categories;
  if (overflow && !expanded) {
    visible = categories.slice(0, Math.max(0, fitting - 2));
    const selected = categories.find((c) => c.id === value);
    // A hidden category that is selected takes the place of the last visible chip, so it never disappears.
    if (selected && !visible.includes(selected)) visible = [...visible.slice(0, Math.max(0, visible.length - 1)), selected];
  }
  const collapsed = overflow && !expanded;

  return (
    <View style={{ gap: Spacing.one }}>
      <Txt variant="caption" color="textSecondary">{label}</Txt>
      <View>
        {/* Invisible copy used only to find out how many chips fit on three rows. */}
        <View key={items} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.chipWrap, { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }]}>
          {[null, ...categories].map((c, i) => (
            <View key={c?.id ?? 'none'} onLayout={(e) => { const y = Math.round(e.nativeEvent.layout.y); setYs((prev) => { const next = prev.length === items ? [...prev] : Array<number>(items).fill(-1); next[i] = y; return next; }); }}>
              {c ? chip(c) : <Chip label={t('common.none')} selected={false} onPress={() => {}} />}
            </View>
          ))}
        </View>
        <View style={styles.chipWrap}>
          <Chip label={t('common.none')} selected={value === null} onPress={() => onChange(null)} />
          {visible.map(chip)}
          {collapsed ? <Chip label="…" accessibilityLabel={t('cat.showAll')} onPress={() => setExpanded(true)} /> : null}
          {overflow && expanded ? <Chip label="▴" accessibilityLabel={t('cat.showLess')} onPress={() => setExpanded(false)} /> : null}
          {createKind && !collapsed ? <Chip label={t('cat.quickAdd')} onPress={() => setCreating(true)} /> : null}
        </View>
      </View>
      {createKind ? (
        <QuickCategorySheet kind={createKind} visible={creating} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); onChange(id); }} />
      ) : null}
    </View>
  );
}

/** Turns measured y offsets into row numbers (0, 1, 2…). */
function toRows(ys: number[]): number[] {
  const levels = [...new Set(ys)].sort((x, y) => x - y);
  return ys.map((y) => levels.indexOf(y));
}

/** Date input: native picker on mobile, plain text (YYYY-MM-DD) as a fallback on the web. */
export function DateField({ value, onChange, label }: { value: string; onChange: (d: string) => void; label: string }) {
  const theme = useTheme();
  const { locale } = useApp();
  const [open, setOpen] = useState(false);
  const pretty = isValidISODate(value)
    ? new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
    : value;
  return (
    <View style={{ gap: Spacing.one }}>
      <Txt variant="caption" color="textSecondary">{label}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={[styles.select, { backgroundColor: theme.card, borderColor: theme.border, justifyContent: 'space-between' }]}>
        <Txt style={{ textTransform: 'capitalize' }}>{pretty}</Txt>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={3} y={5} width={18} height={16} rx={3} />
          <Path d="M3 10h18M8 3v4M16 3v4" />
        </Svg>
      </Pressable>
      <CalendarModal visible={open} value={value} onSelect={onChange} onClose={() => setOpen(false)} />
    </View>
  );
}

export function FormActions({ onSave, onCancel, onDelete, saving, saveLabel }: { onSave: () => void; onCancel: () => void; onDelete?: () => void; saving?: boolean; saveLabel?: string }) {
  const { t } = useApp();
  return (
    <View style={{ gap: Spacing.two }}>
      <Button label={saveLabel ?? t('common.save')} onPress={onSave} loading={saving} />
      <Button label={t('common.cancel')} variant="secondary" onPress={onCancel} />
      {onDelete ? <Button label={t('common.delete')} variant="ghost" onPress={onDelete} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  select: { minHeight: 48, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  search: { minHeight: 44, marginHorizontal: Spacing.three, marginBottom: Spacing.two, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
  currencyRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.three, minHeight: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  emojiCell: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  colorCell: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});

/** Amount input with a built-in calculator (button) and inline maths: "12+8,5" is evaluated when leaving the field. */
export function AmountField({ currency, onChangeText, value, ...rest }: Omit<ComponentProps<typeof Field>, 'right'> & { currency?: string; value: string; onChangeText: (v: string) => void }) {
  const theme = useTheme();
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const decimals = currency ? decimalsOf(currency) : 2;
  const commit = (v: string) => onChangeText(v);
  return (
    <>
      <Field
        {...rest}
        value={value}
        onChangeText={onChangeText}
        onBlur={() => {
          const r = isExpression(value) ? evaluateExpression(value) : null;
          if (r !== null) commit(formatResult(r, decimals));
        }}
        right={
          <Pressable accessibilityRole="button" accessibilityLabel={t('calc.title')} onPress={() => setOpen(true)} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Rect x={4} y={2} width={16} height={20} rx={3} />
              <Path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01" />
            </Svg>
          </Pressable>
        }
      />
      <CalculatorModal visible={open} initial={value} decimals={decimals} onUse={(v) => { commit(v); setOpen(false); }} onClose={() => setOpen(false)} />
    </>
  );
}

export function CategoryRow({ label, icon, iconType, color, mark, onPress }: { label: string; icon: string; iconType?: 'emoji' | 'image'; color: string; mark: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: mark }} onPress={onPress} style={[styles.currencyRow, { gap: Spacing.three }]}>
      <IconBadge icon={icon} iconType={iconType} color={color} size={36} />
      <Txt numberOfLines={1} style={{ flex: 1, fontWeight: '500' }}>{label}</Txt>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: mark ? theme.accent : theme.border, backgroundColor: mark ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {mark ? <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={theme.onAccent} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5 9-10" /></Svg> : null}
      </View>
    </Pressable>
  );
}

/** A small centered window over a dimmed page: tap outside or the cross to close. Saves the room an inline panel would take. */
export function Popup({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.three }}>
        <Pressable accessibilityLabel={title} accessibilityRole="button" onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
        <View style={{ maxHeight: '78%', width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: Radius.lg, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, paddingTop: Spacing.three, overflow: 'hidden' }}>
          <View style={styles.sheetHeader}>
            <Txt variant="headline">{title}</Txt>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
              <Txt color="accent" style={{ fontWeight: '600' }}>✕</Txt>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: Spacing.two }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={{ flexDirection: 'row', gap: Spacing.two, padding: Spacing.three }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Which accounts (and categories) a list or chart looks at, in one popup. Nothing ticked means "all". */
export function FilterPopup({
  visible, onClose, accounts, accountIds, onAccounts, categories, categoryIds, onCategories, noneId,
}: {
  visible: boolean;
  onClose: () => void;
  accounts: Account[];
  accountIds: string[];
  onAccounts: (ids: string[]) => void;
  categories?: Category[];
  categoryIds?: string[];
  onCategories?: (ids: string[]) => void;
  noneId?: string;
}) {
  const { t } = useApp();
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const showCategories = !!categories && !!categoryIds && !!onCategories;
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={t('op.filters')}
      footer={
        <>
          <Button label={t('op.reset')} variant="secondary" onPress={() => { onAccounts([]); onCategories?.([]); }} style={{ flex: 1 }} />
          <Button label={t('common.done')} onPress={onClose} style={{ flex: 1 }} />
        </>
      }>
      <View style={{ paddingHorizontal: Spacing.three, gap: 2 }}>
        <Txt variant="caption" color="textSecondary">{t('op.accounts')}</Txt>
        {accounts.map((a) => (
          <AccountRow key={a.id} account={a} check="box" mark={accountIds.includes(a.id)} onPress={() => onAccounts(toggle(accountIds, a.id))} />
        ))}
        {showCategories ? (
          <>
            <Txt variant="caption" color="textSecondary" style={{ marginTop: Spacing.three }}>{t('op.categories')}</Txt>
            {categories.map((c) => (
              <CategoryRow key={c.id} label={categoryLabel(c, t)} icon={c.icon} iconType={c.iconType} color={c.color} mark={categoryIds.includes(c.id)} onPress={() => onCategories(toggle(categoryIds, c.id))} />
            ))}
            {noneId ? <CategoryRow label={t('common.uncategorized')} icon="❔" color="#8e8e93" mark={categoryIds.includes(noneId)} onPress={() => onCategories(toggle(categoryIds, noneId))} /> : null}
          </>
        ) : null}
      </View>
    </Popup>
  );
}
