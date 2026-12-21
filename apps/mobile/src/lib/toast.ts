export type Toast = { message: string; actionLabel?: string; onAction?: () => void | Promise<void>; durationMs: number };

type Listener = (toast: Toast | null) => void;
let listener: Listener | null = null;

/** The host mounted in the root layout registers itself here. */
export function registerToastHost(l: Listener | null): void {
  listener = l;
}

/** A short message at the bottom of the screen, with an optional action such as "Undo". Replaces the previous one. */
export function showToast(message: string, options: { actionLabel?: string; onAction?: () => void | Promise<void>; durationMs?: number } = {}): void {
  listener?.({ message, actionLabel: options.actionLabel, onAction: options.onAction, durationMs: options.durationMs ?? 6000 });
}
