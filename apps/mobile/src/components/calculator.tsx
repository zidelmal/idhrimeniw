import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { evaluateExpression, formatResult, isExpression } from '@/engine/calc';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/providers/app-provider';

const KEYS: string[][] = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['0', '.', '⌫', '='],
];

/** Calculator for amounts: add up several items, then use the total. Works with the keypad or a hardware keyboard. */
export function CalculatorModal({ visible, initial, decimals, onUse, onClose }: { visible: boolean; initial: string; decimals: number; onUse: (value: string) => void; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useApp();
  const [expr, setExpr] = useState('');
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setExpr(initial.trim());
  }

  const result = evaluateExpression(expr);
  const showResult = result !== null && (isExpression(expr) || expr.trim() !== '');

  const press = (k: string) => {
    if (k === 'C') return setExpr('');
    if (k === '⌫') return setExpr((e) => e.slice(0, -1));
    if (k === '=') return result !== null ? setExpr(formatResult(result, decimals)) : undefined;
    setExpr((e) => e + k);
  };

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.box, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
          <Txt variant="headline">{t('calc.title')}</Txt>
          <View style={[styles.display, { backgroundColor: theme.backgroundElement }]}>
            <TextInput
              value={expr}
              onChangeText={setExpr}
              showSoftInputOnFocus={false}
              autoFocus
              placeholder="0"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel={t('calc.title')}
              onSubmitEditing={() => result !== null && onUse(formatResult(result, decimals))}
              style={[styles.input, { color: theme.text }]}
            />
            <Txt variant="caption" color="textSecondary" style={{ textAlign: 'right', minHeight: 18 }}>
              {showResult ? `= ${formatResult(result, decimals)}` : expr.trim() ? '…' : ''}
            </Txt>
          </View>
          <View style={styles.pad}>
            {KEYS.flat().map((k) => {
              const op = ['÷', '×', '−', '+', '='].includes(k);
              return (
                <Pressable key={k} accessibilityRole="button" accessibilityLabel={k} onPress={() => press(k)} style={styles.keyWrap}>
                  <View style={[styles.key, { backgroundColor: op ? theme.accent : theme.backgroundElement }]}>
                    <Text style={{ color: op ? theme.onAccent : theme.text, fontSize: 22, fontWeight: '600' }}>{k}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <Button label={t('common.cancel')} variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button label={t('calc.use')} disabled={result === null} onPress={() => result !== null && onUse(formatResult(result, decimals))} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  box: { width: '100%', maxWidth: 360, borderRadius: 20, borderWidth: 1, padding: Spacing.three, gap: Spacing.three },
  display: { borderRadius: 14, padding: Spacing.three, gap: 4 },
  input: { fontSize: 30, fontWeight: '700', textAlign: 'right', padding: 0 },
  pad: { flexDirection: 'row', flexWrap: 'wrap' },
  keyWrap: { width: '25%', padding: 4 },
  key: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
