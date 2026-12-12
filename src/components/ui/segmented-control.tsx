import type { StyleProp, ViewStyle } from 'react-native';

import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';

import { AppPressable } from './app-pressable';
import { AppText } from './app-text';
import { AppView } from './app-view';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * RYNO segmented control: high-contrast brand active pill with bounded
 * responsive font scaling (`AppText`) and identical light/dark rendering
 * across iOS and Android.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  style,
  testID,
}: SegmentedControlProps<T>) {
  return (
    <AppView
      row
      accessibilityRole="tablist"
      testID={testID}
      style={style}
      className={cn(
        'rounded-full border border-divider bg-surface-muted p-1',
        disabled && 'opacity-60',
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <AppPressable
            key={option.value}
            disabled={disabled}
            pressScale={0.98}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            onPress={() => {
              if (disabled || selected) return;
              haptics.selection();
              onChange(option.value);
            }}
            className={cn(
              'min-h-[38px] flex-1 items-center justify-center rounded-full px-3 py-1.5',
              selected && 'bg-brand shadow-card-subtle',
            )}
          >
            <AppText
              numberOfLines={1}
              className={cn(
                'text-center text-label-sm font-bold',
                selected ? 'text-brand-foreground' : 'text-foreground-secondary',
              )}
            >
              {option.label}
            </AppText>
          </AppPressable>
        );
      })}
    </AppView>
  );
}
