import { useSyncExternalStore } from 'react';

/**
 * In-app replacement for React Native's `Alert`: same call, `Alert.alert(title, message, buttons,
 * options)`, but drawn by AppAlertHost in the app's own style instead of the plain system dialog.
 */
export interface AppAlertButton {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

export interface AppAlertOptions {
  /** Back button or a tap outside closes it (as the cancel button when there is one). */
  cancelable?: boolean;
  onDismiss?: () => void;
}

export interface AppAlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AppAlertButton[];
  options?: AppAlertOptions;
}

let queue: AppAlertRequest[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AppAlertButton[], options?: AppAlertOptions) {
    queue = [
      ...queue,
      {
        id: nextId++,
        title,
        message,
        buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }],
        options,
      },
    ];
    emit();
  },
};

/** The alert on screen now (they show one at a time, in order). */
export function useCurrentAppAlert(): AppAlertRequest | null {
  return useSyncExternalStore(
    subscribe,
    () => queue[0] ?? null,
    () => null,
  );
}

export function closeAppAlert(id: number) {
  queue = queue.filter((item) => item.id !== id);
  emit();
}
