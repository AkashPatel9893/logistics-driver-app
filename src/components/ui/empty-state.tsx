import { cn } from '@/lib/cn';

import { AppText } from './app-text';
import { AppView } from './app-view';
import { Button } from './button';
import { Icon, type IconName } from './icon';

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

/** Shared empty/error state card with optional action button, matching Customer App style. */
export function EmptyState({
  icon = 'shippingbox.fill',
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <AppView
      center
      className={cn(
        'rounded-3xl border border-divider bg-surface px-6 py-8 shadow-card-subtle',
        className,
      )}
    >
      <AppView center className="mb-4 size-14 rounded-2xl bg-brand-soft">
        <Icon name={icon} size={26} tone="brand" />
      </AppView>
      <AppText className="text-center text-label-lg font-bold text-foreground">{title}</AppText>
      {description ? (
        <AppText className="mt-1.5 text-center text-paragraph-sm text-muted">{description}</AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} size="md" onPress={onAction} className="mt-5 min-w-[160px]" />
      ) : null}
    </AppView>
  );
}
