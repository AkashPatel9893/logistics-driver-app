import type { ComponentPropsWithRef } from 'react';
import { Platform, TextInput, type TextInputInstance } from 'react-native';

import { cn } from '@/lib/cn';
import { resolveSansFontFamily } from '@/theme/typography';

import { stripTypeSizeClasses, useFontScaleLimits } from './app-text';

export type AppTextInputInstance = TextInputInstance;

export interface AppTextInputProps extends ComponentPropsWithRef<typeof TextInput> {
  className?: string;
}

const ANDROID_INPUT_RESET = Platform.OS === 'android' ? { includeFontPadding: false } : null;

export function AppTextInput({
  className,
  style,
  maxFontSizeMultiplier,
  allowFontScaling,
  textAlignVertical,
  placeholderTextColorClassName = 'accent-icon-subtle',
  cursorColorClassName = 'accent-brand',
  selectionColorClassName = 'accent-brand/30',
  ...props
}: AppTextInputProps) {
  const mergedClasses = cn('text-foreground', className);
  const fontFamily = resolveSansFontFamily(mergedClasses);
  const isMultiline = Boolean(props.multiline);
  const scale = useFontScaleLimits(mergedClasses, {
    maxScale: maxFontSizeMultiplier,
    allowFontScaling,
    style,
    fallbackSize: 15,
    // Keep single-line TextInputs naturally centered on both iOS and Android Fabric
    // (never pass `{ lineHeight: undefined }` on Android Fabric — it collapses height to 0).
    omitLineHeight: !isMultiline,
  });

  return (
    <TextInput
      {...props}
      {...scale.props}
      textAlignVertical={textAlignVertical ?? (isMultiline ? 'top' : 'center')}
      placeholderTextColorClassName={placeholderTextColorClassName}
      cursorColorClassName={cursorColorClassName}
      selectionColorClassName={selectionColorClassName}
      className={scale.style ? stripTypeSizeClasses(mergedClasses) : mergedClasses}
      style={[
        ANDROID_INPUT_RESET,
        fontFamily ? { fontFamily, fontWeight: 'normal' } : null,
        style,
        scale.style,
        Platform.OS === 'ios' && !isMultiline ? { lineHeight: undefined } : null,
      ]}
    />
  );
}
