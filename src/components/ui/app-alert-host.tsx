import { Modal, Pressable } from 'react-native';

import { closeAppAlert, useCurrentAppAlert, type AppAlertButton } from '@/lib/app-alert';
import { cn } from '@/lib/cn';

import { AppText } from './app-text';
import { AppView } from './app-view';
import { Button } from './button';
import { Icon } from './icon';

/** Titles that read as a problem get the warning icon; plain notices and questions don't. */
const PROBLEM =
  /could ?n[o']t|can ?n[o']t|unable|fail|error|invalid|denied|not |no internet|offline|expired|required|too (many|far|soon)|wrong|missing|blocked/i;

/**
 * Draws every `Alert.alert` from `@/lib/app-alert` as an in-app card: the title, the message,
 * and the buttons in the app's own style. Mounted once at the root.
 */
export function AppAlertHost() {
  const alert = useCurrentAppAlert();
  if (!alert) return null;

  const { buttons, options } = alert;
  const cancel = buttons.find((b) => b.style === 'cancel');
  const actions = buttons.filter((b) => b !== cancel);
  const isProblem = buttons.some((b) => b.style === 'destructive') || PROBLEM.test(alert.title);
  // Two buttons sit side by side; three or more stack, with the cancel one last.
  const stacked = buttons.length > 2;
  const ordered = stacked
    ? [...actions, ...(cancel ? [cancel] : [])]
    : [...(cancel ? [cancel] : []), ...actions];
  const primary = actions[actions.length - 1];

  const press = (button: AppAlertButton) => {
    closeAppAlert(alert.id);
    button.onPress?.();
  };
  const dismiss = () => {
    if (cancel) return press(cancel);
    if (options?.cancelable === false) return;
    closeAppAlert(alert.id);
    options?.onDismiss?.();
  };

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={dismiss}>
      <Pressable
        onPress={dismiss}
        accessibilityLabel="Close"
        className="flex-1 items-center justify-center bg-black/50 px-6"
      >
        {/* Inner Pressable stops taps on the card from closing it. */}
        <Pressable
          onPress={() => {}}
          accessibilityRole="alert"
          className="w-full max-w-[400px] rounded-3xl bg-surface p-6 shadow-lg"
        >
          {isProblem ? (
            <AppView className="mb-4 size-12 items-center justify-center rounded-full bg-danger/10">
              <Icon name="exclamationmark.triangle.fill" size={22} tone="danger" />
            </AppView>
          ) : null}
          <AppText className="text-[19px] font-extrabold leading-[24px] text-foreground">
            {alert.title}
          </AppText>
          {alert.message ? (
            <AppText className="mt-2 text-[15px] leading-[22px] text-muted">
              {alert.message}
            </AppText>
          ) : null}
          <AppView className={cn('mt-6 gap-2.5', stacked ? '' : 'flex-row')}>
            {ordered.map((button, index) => (
              <Button
                key={`${button.text ?? 'OK'}-${index}`}
                label={button.text ?? 'OK'}
                size="md"
                variant={
                  button.style === 'destructive'
                    ? 'destructive'
                    : button === cancel
                      ? 'secondary'
                      : button === primary
                        ? 'brand'
                        : 'outline'
                }
                className={cn(
                  stacked ? 'w-full' : 'flex-1',
                  button.style !== 'destructive' && button === primary && 'rounded-2xl',
                )}
                onPress={() => press(button)}
              />
            ))}
          </AppView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
