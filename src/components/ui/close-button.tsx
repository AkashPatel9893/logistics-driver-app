import { Path, Svg } from 'react-native-svg';

import { cn } from '@/lib/cn';
import { useThemeColor, type ThemeColor } from '@/theme/use-theme-color';

import { AppPressable } from './app-pressable';

export function XMarkIcon({
  size = 20,
  tone = 'foreground',
}: {
  size?: number;
  tone?: ThemeColor;
}) {
  const color = useThemeColor(tone);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 6 L18 18 M18 6 L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

export function TrashIcon({ size = 18, tone = 'danger' }: { size?: number; tone?: ThemeColor }) {
  const color = useThemeColor(tone);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export interface CloseButtonProps {
  onPress: () => void;
  variant?: 'plain' | 'filled' | 'clear';
  label?: string;
  tone?: ThemeColor;
  className?: string;
}

/**
 * The app's single close (×) button, matching Customer App:
 * - `plain`: screen header or row action (44 pt target)
 * - `filled`: sheet header or over content (36 pt surface-muted circle)
 * - `clear`: inside a text field (20 pt icon-subtle circle)
 */
export function CloseButton({
  onPress,
  variant = 'plain',
  label = 'Close',
  tone,
  className,
}: CloseButtonProps) {
  if (variant === 'clear') {
    return (
      <AppPressable
        onPress={onPress}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={cn('size-5 items-center justify-center rounded-full bg-icon-subtle', className)}
      >
        <XMarkIcon size={12} tone="surface" />
      </AppPressable>
    );
  }
  const filled = variant === 'filled';
  return (
    <AppPressable
      onPress={onPress}
      hitSlop={filled ? 8 : 4}
      pressScale={0.92}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={cn(
        'items-center justify-center rounded-full',
        filled ? 'size-9 bg-surface-muted active:opacity-70' : 'size-11 active:bg-surface-muted',
        className,
      )}
    >
      <XMarkIcon size={filled ? 16 : 22} tone={tone ?? 'foreground'} />
    </AppPressable>
  );
}
