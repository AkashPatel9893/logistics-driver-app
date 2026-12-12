import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import type { ThemeColor } from '@/theme/use-theme-color';

import { AppPressable, type AppPressableProps } from './app-pressable';
import { AppSpinner } from './app-spinner';
import { AppText } from './app-text';
import { AppView } from './app-view';

export type ButtonVariant =
  'primary' | 'brand' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'destructive-soft';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';
export type ButtonShape = 'rounded' | 'pill';

export interface ButtonProps extends Omit<AppPressableProps, 'children'> {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  align?: 'center' | 'between';
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  textClassName?: string;
}

interface VariantStyle {
  container: string;
  disabledContainer: string;
  text: string;
  disabledText: string;
  spinner: ThemeColor;
}

const PRIMARY_VARIANT: VariantStyle = {
  container: 'bg-brand active:opacity-85',
  disabledContainer: 'bg-disabled-bg',
  text: 'text-brand-foreground font-semibold',
  disabledText: 'text-disabled-fg font-semibold',
  spinner: 'brand-foreground',
};

const VARIANTS: Record<ButtonVariant, VariantStyle> = {
  primary: PRIMARY_VARIANT,
  // Alias of primary so all primary CTAs share Ryno's orange brand button.
  brand: PRIMARY_VARIANT,
  secondary: {
    container: 'bg-surface-muted active:bg-border',
    disabledContainer: 'bg-disabled-bg',
    text: 'text-foreground font-semibold',
    disabledText: 'text-disabled-fg font-semibold',
    spinner: 'foreground',
  },
  outline: {
    container: 'bg-transparent border border-border-strong active:bg-surface-muted',
    disabledContainer: 'bg-transparent border border-border',
    text: 'text-foreground font-semibold',
    disabledText: 'text-disabled-fg font-semibold',
    spinner: 'foreground',
  },
  ghost: {
    container: 'bg-transparent active:bg-surface-muted',
    disabledContainer: 'bg-transparent',
    text: 'text-foreground font-semibold',
    disabledText: 'text-disabled-fg font-semibold',
    spinner: 'foreground',
  },
  destructive: {
    container: 'bg-danger active:opacity-85',
    disabledContainer: 'bg-disabled-bg',
    text: 'text-brand-foreground font-semibold',
    disabledText: 'text-disabled-fg font-semibold',
    spinner: 'brand-foreground',
  },
  'destructive-soft': {
    container: 'bg-surface-muted active:bg-danger-soft',
    disabledContainer: 'bg-disabled-bg',
    text: 'text-danger font-semibold',
    disabledText: 'text-disabled-fg font-semibold',
    spinner: 'danger',
  },
};

const SIZES: Record<ButtonSize, { container: string; radius: string; text: string }> = {
  sm: { container: 'min-h-10 px-4 py-2', radius: 'rounded-xl', text: 'text-label-sm' },
  md: { container: 'min-h-12 px-5 py-2.5', radius: 'rounded-2xl', text: 'text-label-md' },
  lg: { container: 'min-h-14 px-6 py-3', radius: 'rounded-2xl', text: 'text-label-md' },
  icon: { container: 'size-11', radius: 'rounded-2xl', text: 'text-label-md' },
};

export function Button({
  label,
  variant = 'primary',
  size = 'lg',
  shape = 'rounded',
  align = 'center',
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  className,
  textClassName,
  accessibilityLabel,
  ...props
}: ButtonProps) {
  const styles = VARIANTS[variant];
  const isDisabled = disabled || loading;
  const showDisabledLook = disabled && !loading;

  return (
    <AppPressable
      disabled={isDisabled}
      dimOnDisabled={false}
      accessibilityLabel={accessibilityLabel ?? label}
      pressScale={0.97}
      accessibilityState={{ busy: loading }}
      className={cn(
        'relative flex-row items-center gap-2',
        align === 'between' ? 'justify-between' : 'justify-center',
        SIZES[size].container,
        shape === 'pill' ? 'rounded-full' : SIZES[size].radius,
        showDisabledLook ? styles.disabledContainer : styles.container,
        className,
      )}
      {...props}
    >
      {/* Never flattened: otherwise adding opacity-0 on `loading` re-parents the label mid press
          animation, and Android throws "addViewAt: ... already has a parent". */}
      <AppView
        row
        collapsable={false}
        className={cn(
          'items-center gap-2',
          align === 'between' ? 'flex-1 justify-between' : 'justify-center',
          loading && 'opacity-0',
        )}
      >
        {leftIcon}
        {label ? (
          <AppText
            className={cn(
              'shrink',
              align === 'between' ? 'text-left' : 'text-center',
              SIZES[size].text,
              showDisabledLook ? styles.disabledText : styles.text,
              textClassName,
            )}
          >
            {label}
          </AppText>
        ) : null}
        {rightIcon}
      </AppView>
      {loading ? (
        <AppView pointerEvents="none" center className="absolute inset-0">
          <AppSpinner tone={styles.spinner} />
        </AppView>
      ) : null}
    </AppPressable>
  );
}
