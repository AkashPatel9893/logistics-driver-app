import type { ComponentPropsWithRef } from 'react';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { withUniwind } from 'uniwind';

import { cn } from '@/lib/cn';

const StyledKeyboardAvoidingView = withUniwind(KeyboardAvoidingView);
const StyledKeyboardAwareScrollView = withUniwind(KeyboardAwareScrollView);

/*
 * Which one to use:
 * - A scrolling form: AppKeyboardAwareScrollView. It scrolls the focused field (and `bottomOffset`
 *   below it) above the keyboard.
 * - A fixed bottom bar that must ride on the keyboard (chat composer, footer button, bottom sheet):
 *   AppKeyboardAvoidingView around the screen.
 */

export interface AppKeyboardAvoidingViewProps extends ComponentPropsWithRef<
  typeof StyledKeyboardAvoidingView
> {
  className?: string;
}

export function AppKeyboardAvoidingView({
  className,
  // 'padding' on Android too: the app is edge-to-edge, so the OS no longer resizes the window for
  // the keyboard (adjustResize has no effect) and inputs would otherwise sit behind it.
  behavior = 'padding',
  ...props
}: AppKeyboardAvoidingViewProps) {
  return (
    <StyledKeyboardAvoidingView
      behavior={behavior}
      className={cn('flex-1', className)}
      {...props}
    />
  );
}

export interface AppKeyboardAwareScrollViewProps extends ComponentPropsWithRef<
  typeof StyledKeyboardAwareScrollView
> {
  className?: string;
  contentContainerClassName?: string;
}

export function AppKeyboardAwareScrollView({
  className,
  contentContainerClassName,
  bottomOffset = 24,
  keyboardShouldPersistTaps = 'handled',
  showsVerticalScrollIndicator = false,
  ...props
}: AppKeyboardAwareScrollViewProps) {
  return (
    <StyledKeyboardAwareScrollView
      bottomOffset={bottomOffset}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      className={cn('flex-1', className)}
      contentContainerClassName={cn('grow', contentContainerClassName)}
      {...props}
    />
  );
}
