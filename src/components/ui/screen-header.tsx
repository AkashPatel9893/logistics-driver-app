import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

import { AppText } from './app-text';
import { AppView } from './app-view';
import { LiquidGlassBackButton } from './liquid-glass-back-button';

export interface ScreenHeaderProps {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  /** Optional trailing element (action button, badge). */
  right?: ReactNode;
  /** Float over content (maps) instead of taking layout space. */
  floating?: boolean;
  /** Surface bar with bottom border (`surface`) vs transparent canvas (`transparent`). */
  variant?: 'surface' | 'transparent';
  className?: string;
}

/** Safe-area-aware header with a standardized 44pt back button, title/subtitle, and trailing slot. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
  floating = false,
  variant = 'transparent',
  className,
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const isSurface = !floating && variant === 'surface';

  return (
    <AppView
      style={{ paddingTop: Math.max(insets.top, 12) + 4 }}
      pointerEvents={floating ? 'box-none' : 'auto'}
      className={cn(
        'flex-row items-center gap-3 px-4',
        floating
          ? 'absolute inset-x-0 top-0 z-10 justify-between'
          : isSurface
            ? 'border-b border-divider bg-surface pb-3.5 shadow-header-bar'
            : 'pb-3.5',
        className,
      )}
    >
      {onBack ? <LiquidGlassBackButton onPress={onBack} size={44} controlSize="large" /> : null}
      {title || subtitle ? (
        <AppView className="min-w-0 flex-1">
          {title ? (
            <AppText
              accessibilityRole="header"
              numberOfLines={1}
              className="text-heading-xs font-bold tracking-tight text-foreground"
            >
              {title}
            </AppText>
          ) : null}
          {subtitle ? (
            <AppText numberOfLines={2} className="mt-0.5 text-label-xs text-muted">
              {subtitle}
            </AppText>
          ) : null}
        </AppView>
      ) : null}
      {right}
    </AppView>
  );
}
