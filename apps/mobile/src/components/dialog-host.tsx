import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { registerDialogHost, type DialogRequest } from '@/lib/errors';

/** Web-only: renders confirm/error dialogs requested through lib/errors. Native uses Alert. */
export function DialogHost() {
  const theme = useTheme();
  const [queue, setQueue] = useState<DialogRequest[]>([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    registerDialogHost((d) => setQueue((q) => [...q, d]));
    return () => registerDialogHost(null);
  }, []);

  const current = queue[0];
  if (Platform.OS !== 'web' || !current) return null;

  const close = (ok: boolean) => {
    setQueue((q) => q.slice(1));
    current.resolve(ok);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => close(false)}>
      <Pressable style={styles.backdrop} onPress={() => close(false)}>
        <Pressable style={[styles.box, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
          {current.title ? <Txt variant="headline">{current.title}</Txt> : null}
          <Txt>{current.message}</Txt>
          <View style={styles.actions}>
            {current.cancelLabel ? (
              <Button label={current.cancelLabel} variant="secondary" onPress={() => close(false)} style={{ flex: 1 }} />
            ) : null}
            <Button label={current.okLabel} variant={current.destructive ? 'danger' : 'primary'} onPress={() => close(true)} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  box: { width: '100%', maxWidth: 420, borderRadius: 20, borderWidth: 1, padding: Spacing.four, gap: Spacing.three },
  actions: { flexDirection: 'row', gap: Spacing.two },
});
