import { Alert, Platform } from 'react-native';

/**
 * react-native-web does not implement Alert.alert, and native window.confirm/alert are blocked in
 * embedded browsers. On web we therefore render our own dialog (see components/dialog-host.tsx).
 */
export type DialogRequest = {
  title?: string;
  message: string;
  okLabel: string;
  cancelLabel?: string;
  destructive: boolean;
  resolve: (ok: boolean) => void;
};

let present: ((d: DialogRequest) => void) | null = null;

/** Registered by <DialogHost/> on web. */
export function registerDialogHost(fn: ((d: DialogRequest) => void) | null) {
  present = fn;
}

export function showError(title: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  if (Platform.OS === 'web') {
    if (present) present({ title, message, okLabel: 'OK', destructive: false, resolve: () => {} });
    else window.alert(`${title}\n\n${message}`);
  } else Alert.alert(title, message);
}

export function confirm(message: string, okLabel: string, cancelLabel: string, destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (!present) return Promise.resolve(window.confirm(message));
    return new Promise((resolve) => present!({ message, okLabel, cancelLabel, destructive, resolve }));
  }
  return new Promise((resolve) =>
    Alert.alert(
      '',
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: okLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}
