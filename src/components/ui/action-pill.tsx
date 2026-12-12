import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import type { ThemeColor } from '@/theme/use-theme-color';

import { AppPressable, type AppPressableProps } from './app-pressable';
import { AppSpinner } from './app-spinner';
import { AppText } from './app-text';
import { AppView } from './app-view';
import { Icon, type IconName } from './icon';

export type ActionPillVariant = 'muted' | 'surface' | 'brand' | 'danger' | 'glass';
export type ActionPillSize = 'xs' | 'sm' | 'md';

export interface ActionPillProps extends Omit<AppPressableProps, 'children'> {
  label: string;
  variant?: ActionPillVariant;
  size?: ActionPillSize;
  icon?: IconName;
  iconTone?: ThemeColor;
  rightIcon?: IconName;
  rightIconTone?: ThemeColor;
  loading?: boolean;
  textClassName?: string;
  leading?: ReactNode;
}

const VARIANTS: Record<
  ActionPillVariant,
  { box: string; text: string; icon: ThemeColor; spinner: ThemeColor }
> = {
  muted: {
    box: 'bg-surface-muted active:bg-border',
    text: 'text-foreground',
    icon: 'foreground',
    spinner: 'foreground',
  },
  surface: {
    box: 'bg-background active:opacity-75',
    text: 'text-foreground',
    icon: 'foreground',
    spinner: 'foreground',
  },
  brand: {
    box: 'bg-brand active:opacity-85',
    text: 'text-brand-foreground',
    icon: 'brand-foreground',
    spinner: 'brand-foreground',
  },
  danger: {
    box: 'bg-danger-soft active:opacity-80',
    text: 'text-danger',
    icon: 'danger',
    spinner: 'danger',
  },
  glass: {
    box: 'bg-white/20 active:bg-white/30',
    text: 'text-brand-foreground',
    icon: 'brand-foreground',
    spinner: 'brand-foreground',
  },
};

const SIZES: Record<ActionPillSize, { box: string; text: string; iconSize: number; slot: string }> =
  {
    xs: {
      box: 'min-h-7 gap-1 px-2.5 py-1',
      text: 'text-label-xs font-semibold',
      iconSize: 12,
      slot: 'size-3.5',
    },
    sm: {
      box: 'min-h-8 gap-1.5 px-3 py-1',
      text: 'text-label-sm font-semibold',
      iconSize: 14,
      slot: 'size-4',
    },
    md: {
      box: 'min-h-11 gap-2 px-4 py-2',
      text: 'text-label-md font-semibold',
      iconSize: 16,
      slot: 'size-5',
    },
  };

/** Compact rounded-full pill button for contextual actions (Test sound, Navigate, Call, SOS, Share). */
export function ActionPill({
  label,
  variant = 'muted',
  size = 'sm',
  icon,
  iconTone,
  rightIcon,
  rightIconTone,
  loading = false,
  disabled = false,
  className,
  textClassName,
  leading,
  accessibilityLabel,
  ...props
}: ActionPillProps) {
  const v = VARIANTS[variant];
  const s = SIZES[size];
  const isDisabled = disabled || loading;
  const showDisabledLook = disabled && !loading;

  return (
    <AppPressable
      disabled={isDisabled}
      dimOnDisabled={false}
      pressScale={0.95}
      hitSlop={size === 'xs' ? 6 : 4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ busy: loading }}
      className={cn(
        'shrink-0 flex-row items-center justify-center rounded-full',
        s.box,
        showDisabledLook ? 'bg-disabled-bg' : v.box,
        className,
      )}
      {...props}
    >
      {leading}
      {icon || loading ? (
        <AppView center className={s.slot}>
          {loading ? (
            <AppSpinner tone={v.spinner} />
          ) : icon ? (
            <Icon
              name={icon}
              size={s.iconSize}
              tone={showDisabledLook ? 'disabled-fg' : (iconTone ?? v.icon)}
            />
          ) : null}
        </AppView>
      ) : null}
      <AppText
        numberOfLines={1}
        className={cn(s.text, showDisabledLook ? 'text-disabled-fg' : v.text, textClassName)}
      >
        {label}
      </AppText>
      {rightIcon ? (
        <Icon
          name={rightIcon}
          size={s.iconSize - 2}
          tone={showDisabledLook ? 'disabled-fg' : (rightIconTone ?? v.icon)}
        />
      ) : null}
    </AppPressable>
  );
}
