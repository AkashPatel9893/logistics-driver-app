import { cn } from '@/lib/cn';
import type { ThemeColor } from '@/theme/use-theme-color';

import { AppText } from './app-text';
import { AppView } from './app-view';
import { Icon, type IconName } from './icon';

export type StatusTagTone = 'success' | 'danger' | 'brand' | 'warning' | 'neutral';
export type StatusTagEmphasis = 'soft' | 'solid';

export interface StatusTagProps {
  label: string;
  tone?: StatusTagTone;
  emphasis?: StatusTagEmphasis;
  icon?: IconName;
  dot?: boolean;
  className?: string;
}

const SOFT_STYLES: Record<
  StatusTagTone,
  { box: string; text: string; dot: string; icon: ThemeColor }
> = {
  success: { box: 'bg-success-soft', text: 'text-success', dot: 'bg-success', icon: 'success' },
  danger: { box: 'bg-danger/10', text: 'text-danger', dot: 'bg-danger', icon: 'danger' },
  brand: { box: 'bg-brand/15', text: 'text-brand-strong', dot: 'bg-brand', icon: 'brand-strong' },
  warning: { box: 'bg-warning-soft', text: 'text-warning', dot: 'bg-warning', icon: 'warning' },
  neutral: { box: 'bg-surface-muted', text: 'text-muted', dot: 'bg-muted', icon: 'muted' },
};

const SOLID_STYLES: Record<
  StatusTagTone,
  { box: string; text: string; dot: string; icon: ThemeColor }
> = {
  success: {
    box: 'bg-success',
    text: 'text-brand-foreground',
    dot: 'bg-brand-foreground',
    icon: 'brand-foreground',
  },
  danger: {
    box: 'bg-danger',
    text: 'text-brand-foreground',
    dot: 'bg-brand-foreground',
    icon: 'brand-foreground',
  },
  brand: {
    box: 'bg-brand',
    text: 'text-brand-foreground',
    dot: 'bg-brand-foreground',
    icon: 'brand-foreground',
  },
  warning: {
    box: 'bg-warning',
    text: 'text-brand-foreground',
    dot: 'bg-brand-foreground',
    icon: 'brand-foreground',
  },
  neutral: {
    box: 'bg-inverse',
    text: 'text-inverse-foreground',
    dot: 'bg-inverse-foreground',
    icon: 'inverse-foreground',
  },
};

/**
 * The app's single status/tag pill (matching Customer App): rounded-full, sentence-case
 * label-xs semibold, with soft or solid emphasis and optional leading dot or icon.
 */
export function StatusTag({
  label,
  tone = 'neutral',
  emphasis = 'soft',
  icon,
  dot = false,
  className,
}: StatusTagProps) {
  const s = emphasis === 'solid' ? SOLID_STYLES[tone] : SOFT_STYLES[tone];

  return (
    <AppView
      row
      className={cn(
        'shrink-0 items-center gap-1.5 self-start rounded-full px-2.5 py-1',
        s.box,
        className,
      )}
    >
      {dot ? <AppView className={cn('size-1.5 rounded-full', s.dot)} /> : null}
      {icon ? <Icon name={icon} size={13} tone={s.icon} /> : null}
      <AppText numberOfLines={1} className={cn('text-label-xs font-semibold', s.text)}>
        {label}
      </AppText>
    </AppView>
  );
}
