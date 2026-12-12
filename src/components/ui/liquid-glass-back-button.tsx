import { useUniwind } from 'uniwind';

import { cn } from '@/lib/cn';

import { AppPressable } from './app-pressable';
import { AppView } from './app-view';
import { Icon } from './icon';
import type {
  BackButtonControlSize,
  LiquidGlassBackButtonProps,
} from './liquid-glass-back-button.types';

export type { LiquidGlassBackButtonProps };

const ICON_SIZE: Record<BackButtonControlSize, number> = {
  mini: 14,
  small: 16,
  regular: 18,
  large: 22,
  extraLarge: 26,
};

const RIPPLE = { dark: 'rgba(255,255,255,0.15)', light: 'rgba(0,0,0,0.08)' } as const;

export function LiquidGlassBackButton({
  onPress,
  accessibilityLabel = 'Back',
  size = 44,
  controlSize = 'large',
}: LiquidGlassBackButtonProps) {
  const { theme } = useUniwind();
  const isDark = theme === 'dark';

  return (
    <AppPressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      pressScale={0.92}
      pressedClassName=""
      className="items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size }}
      android_ripple={{ color: isDark ? RIPPLE.dark : RIPPLE.light, radius: size / 2 }}
    >
      <AppView
        pointerEvents="none"
        className={cn('absolute inset-0 rounded-full border border-border/60 bg-surface/85')}
      />
      <AppView className="-ml-0.5">
        <Icon name="chevron.left" size={ICON_SIZE[controlSize]} tone="foreground" />
      </AppView>
    </AppPressable>
  );
}
