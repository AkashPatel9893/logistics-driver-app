import { Button, Host } from '@expo/ui/swift-ui';
import {
  buttonBorderShape,
  buttonStyle,
  controlSize,
  frame,
  labelStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { useUniwind } from 'uniwind';

import type { LiquidGlassBackButtonProps } from './liquid-glass-back-button.types';

export type { LiquidGlassBackButtonProps };

const TINT = { dark: '#F4F4F5', light: '#141210' } as const;

export function LiquidGlassBackButton({
  onPress,
  accessibilityLabel = 'Back',
  size = 44,
  controlSize: controlSizeProp = 'large',
}: LiquidGlassBackButtonProps) {
  const { theme } = useUniwind();

  return (
    <Host alignment="center" style={{ width: size, height: size }}>
      <Button
        label={accessibilityLabel}
        systemImage="chevron.left"
        modifiers={[
          buttonStyle('glass'),
          controlSize(controlSizeProp),
          labelStyle('iconOnly'),
          buttonBorderShape('circle'),
          tint(theme === 'dark' ? TINT.dark : TINT.light),
          frame({ width: size, height: size, alignment: 'center' }),
        ]}
        onPress={onPress}
      />
    </Host>
  );
}
