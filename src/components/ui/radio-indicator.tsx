import { cn } from '@/lib/cn';

import { AppView } from './app-view';
import { Icon } from './icon';

export interface RadioIndicatorProps {
  selected: boolean;
  className?: string;
}

/** Single-select radio circle using Ryno's orange active fill with a white checkmark. */
export function RadioIndicator({ selected, className }: RadioIndicatorProps) {
  return (
    <AppView
      center
      className={cn(
        'size-6 shrink-0 rounded-full border-2',
        selected ? 'border-brand bg-brand' : 'border-border-strong',
        className,
      )}
    >
      {selected ? <Icon name="checkmark" size={13} tone="brand-foreground" /> : null}
    </AppView>
  );
}
