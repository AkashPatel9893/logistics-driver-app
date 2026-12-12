import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';

import { AppPressable } from './app-pressable';
import { AppView } from './app-view';

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel: string;
}

/** Crisp pill switch matching Ryno tokens with accessible switch semantics. */
export function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  accessibilityLabel,
}: ToggleSwitchProps) {
  return (
    <AppPressable
      onPress={() => {
        haptics.selection();
        onChange(!checked);
      }}
      disabled={disabled}
      hitSlop={8}
      pressScale={0.96}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled }}
      className={cn(
        'h-7 w-12 justify-center rounded-full px-0.5',
        checked ? 'bg-brand' : 'bg-border-strong',
        disabled && 'opacity-50',
      )}
    >
      <AppView
        className={cn(
          'size-6 rounded-full bg-brand-foreground shadow-card-subtle',
          checked ? 'self-end' : 'self-start',
        )}
      />
    </AppPressable>
  );
}
