import { AppPressable, AppText, AppView, Icon } from '@/components/ui';
import { cn } from '@/lib/cn';

interface AgeConfirmationCheckboxProps {
  checked: boolean;
  onToggle: () => void;
  className?: string;
}

/** Required sign-up consent: the account holder confirms they are 18 or older. */
export function AgeConfirmationCheckbox({
  checked,
  onToggle,
  className,
}: AgeConfirmationCheckboxProps) {
  return (
    <AppPressable
      onPress={onToggle}
      hitSlop={6}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel="I confirm I am 18 years or older"
      className={cn('flex-row items-center gap-2.5', className)}
    >
      <AppView
        center
        className={cn(
          'size-5 rounded-[5px] border-2',
          checked ? 'border-brand bg-brand' : 'border-border-strong bg-surface',
        )}
      >
        {checked ? <Icon name="checkmark" size={12} tone="brand-foreground" /> : null}
      </AppView>
      <AppText className="flex-1 text-label-sm font-medium text-foreground">
        I confirm I am 18 years or older
      </AppText>
    </AppPressable>
  );
}
