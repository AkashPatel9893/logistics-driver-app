import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useResponsiveLayout } from '@/components/layout/responsive';
import { cn } from '@/lib/cn';

import { AppKeyboardAvoidingView } from './app-keyboard-avoiding-view';
import { AppText } from './app-text';
import { AppView } from './app-view';
import { CloseButton } from './close-button';

export interface AppSheetModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Keep keyboard above composer/input fields inside the sheet. */
  keyboardAware?: boolean;
  /** Optional override for the sheet container classes. */
  className?: string;
}

/**
 * Unified bottom-sheet modal used across Driver & Fleet flows: crisp `bg-surface` rounded-t-3xl
 * container, drag handle, consistent `CloseButton variant="filled"`, backdrop tap-to-dismiss,
 * and safe-area bottom inset clearance for Android 3-button & gesture navigation.
 */
export function AppSheetModal({
  visible,
  onClose,
  title,
  subtitle,
  children,
  keyboardAware = false,
  className,
}: AppSheetModalProps) {
  const insets = useSafeAreaInsets();
  // Tablets and open foldables: a centred card instead of an edge-to-edge sheet.
  const { sheetMaxWidth } = useResponsiveLayout();

  const sheetBody = (
    <AppView
      className={cn('rounded-t-3xl bg-surface px-5 pt-3 shadow-sheet', className)}
      style={{
        paddingBottom: Math.max(insets.bottom, 20) + 12,
        width: '100%',
        maxWidth: sheetMaxWidth,
        alignSelf: 'center',
      }}
    >
      <AppView className="mb-3 items-center">
        <AppView className="h-1 w-10 rounded-full bg-border-strong" />
      </AppView>
      {title ? (
        <AppView row className="mb-4 items-start justify-between gap-3">
          <AppView className="min-w-0 flex-1">
            <AppText
              accessibilityRole="header"
              className="text-heading-xs font-bold text-foreground"
            >
              {title}
            </AppText>
            {subtitle ? (
              <AppText className="mt-0.5 text-paragraph-sm text-muted">{subtitle}</AppText>
            ) : null}
          </AppView>
          <CloseButton variant="filled" onPress={onClose} />
        </AppView>
      ) : null}
      {children}
    </AppView>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <AppView className="flex-1 justify-end bg-black/45">
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        {keyboardAware ? (
          <AppKeyboardAvoidingView className="justify-end" pointerEvents="box-none">
            {sheetBody}
          </AppKeyboardAvoidingView>
        ) : (
          sheetBody
        )}
      </AppView>
    </Modal>
  );
}
