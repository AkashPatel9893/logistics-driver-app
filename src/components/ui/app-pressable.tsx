import type { ComponentPropsWithRef } from 'react';
import { Pressable, type GestureResponderEvent } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { DURATION, ENTER_EASE_OUT } from '@/lib/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface AppPressableProps extends Omit<
  ComponentPropsWithRef<typeof Pressable>,
  'className'
> {
  className?: string;
  /** Optional classes applied while pressed, via Uniwind's `active:` variant. None by default. */
  pressedClassName?: string;
  /**
   * Scale to shrink to while pressed (e.g. 0.97) for button-like controls.
   * Animated on the UI thread with a short ease-out; leave unset for full-width rows.
   */
  pressScale?: number;
  /** Whether to dim opacity when disabled (default true; Button sets false to use disabled tokens). */
  dimOnDisabled?: boolean;
}

/** Pressable with optional scale feedback and disabled styling; it does not dim when pressed. */
export function AppPressable({
  ref,
  className,
  pressedClassName,
  pressScale,
  dimOnDisabled = true,
  disabled,
  accessibilityRole = 'button',
  accessibilityState,
  ...props
}: AppPressableProps) {
  const shared = {
    ...props,
    disabled,
    accessibilityRole,
    accessibilityState: { ...accessibilityState, disabled: Boolean(disabled) },
    className: cn(
      className,
      !disabled && pressedClassName,
      disabled && dimOnDisabled && 'opacity-40',
    ),
  };

  // Plain Pressable when there is no scale: no hooks, no animated node.
  if (pressScale === undefined) return <Pressable ref={ref} {...shared} />;
  return <ScaledPressable ref={ref} pressScale={pressScale} {...shared} />;
}

/** Press scale driven by a shared value, so a tap never re-renders the button's children. */
function ScaledPressable({
  ref,
  pressScale,
  disabled,
  style,
  onPressIn,
  onPressOut,
  ...props
}: Omit<AppPressableProps, 'pressedClassName'> & { pressScale: number }) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const animateTo = (value: number) => {
    scale.set(
      withTiming(value, {
        duration: DURATION.press,
        easing: ENTER_EASE_OUT,
        reduceMotion: ReduceMotion.System,
      }),
    );
  };

  return (
    <AnimatedPressable
      ref={ref as any}
      disabled={disabled}
      {...props}
      onPressIn={(event: GestureResponderEvent) => {
        if (!disabled) animateTo(pressScale);
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        animateTo(1);
        onPressOut?.(event);
      }}
      style={[typeof style === 'function' ? undefined : style, animatedStyle]}
    />
  );
}
