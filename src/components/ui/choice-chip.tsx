import { cn } from '@/lib/cn';

import { AppPressable, type AppPressableProps } from './app-pressable';
import { AppSpinner } from './app-spinner';
import { AppText } from './app-text';
import { AppView } from './app-view';
import { Icon, type IconName } from './icon';

export interface ChoiceChipProps extends Omit<AppPressableProps, 'children'> {
  label: string;
  selected?: boolean;
  icon?: IconName;
  loading?: boolean;
  size?: 'sm' | 'md';
  textClassName?: string;
}

/** Selectable rounded-full chip using Ryno's orange active accent (matching Customer App). */
export function ChoiceChip({
  label,
  selected = false,
  icon,
  loading = false,
  disabled = false,
  size = 'md',
  className,
  textClassName,
  accessibilityRole = 'button',
  accessibilityState,
  accessibilityLabel,
  ...props
}: ChoiceChipProps) {
  const isDisabled = disabled || loading;
  const showDisabledLook = disabled && !loading;

  return (
    <AppPressable
      disabled={isDisabled}
      dimOnDisabled={false}
      pressScale={0.96}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...accessibilityState,
        selected: accessibilityRole === 'button' ? selected : undefined,
        checked:
          accessibilityRole === 'checkbox' || accessibilityRole === 'radio' ? selected : undefined,
        busy: loading,
      }}
      className={cn(
        'flex-row items-center justify-center rounded-full border',
        size === 'sm' ? 'min-h-9 gap-1.5 px-3 py-1.5' : 'min-h-10 gap-1.5 px-3.5 py-2',
        showDisabledLook
          ? 'border-border bg-disabled-bg'
          : selected
            ? 'border-brand bg-brand-soft'
            : 'border-border bg-surface active:bg-surface-muted',
        className,
      )}
      {...props}
    >
      {icon || loading ? (
        <AppView center className="size-4">
          {loading ? (
            <AppSpinner tone={selected ? 'brand' : 'foreground'} />
          ) : icon ? (
            <Icon
              name={icon}
              size={size === 'sm' ? 14 : 15}
              tone={showDisabledLook ? 'disabled-fg' : selected ? 'brand' : 'foreground'}
            />
          ) : null}
        </AppView>
      ) : null}
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        className={cn(
          'text-label-sm font-semibold',
          showDisabledLook
            ? 'text-disabled-fg'
            : selected
              ? 'text-brand-strong'
              : 'text-foreground',
          textClassName,
        )}
      >
        {label}
      </AppText>
    </AppPressable>
  );
}
