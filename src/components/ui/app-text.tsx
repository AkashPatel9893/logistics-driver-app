import type { ComponentPropsWithRef } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { cn } from '@/lib/cn';
import { resolveSansFontFamily, TYPE_SCALE, type TypeStyle } from '@/theme/typography';

export type TextVariant =
  'display' | 'title' | 'heading' | 'subtitle' | 'body' | 'caption' | 'muted' | 'code';

export interface AppTextProps extends ComponentPropsWithRef<typeof Text> {
  variant?: TextVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<TextVariant, string> = {
  display: 'text-heading-md font-bold tracking-tight text-foreground',
  title: 'text-heading-sm font-bold tracking-tight text-foreground',
  heading: 'text-heading-xs font-bold text-foreground',
  subtitle: 'text-label-md font-semibold text-foreground-emphasis',
  body: 'text-paragraph-md font-normal text-foreground',
  caption: 'text-label-sm font-medium text-foreground-tertiary',
  muted: 'text-paragraph-sm font-normal text-muted',
  code: 'rounded bg-surface-muted p-1 font-mono text-label-xs text-foreground-secondary',
};

/**
 * Text follows the phone's text size setting, like Uber (matching the Customer App): bigger or
 * smaller, but strictly within 85%–120% of the design so min or max system text settings can't
 * break layouts. Outside that range we turn React Native's scaling off and scale both fontSize
 * and lineHeight ourselves. That enforces the 85% floor (RN has no minFontSizeMultiplier) AND
 * works around RN 0.88 Android Fabric's TextAttributeProps bug where lineHeight/letterSpacing
 * scale by the raw system fontScale instead of maxFontSizeMultiplier, causing giant line gaps at
 * max font size.
 */
export const MIN_FONT_SCALE = 0.85;
export const MAX_FONT_SCALE = 1.2;

/** Standard Tailwind fallback sizes while screens transition to semantic TYPE_SCALE tokens. */
const TAILWIND_TEXT_SCALE: Record<string, { size: number; lineHeight: number }> = {
  xs: { size: 12, lineHeight: 16 },
  sm: { size: 14, lineHeight: 20 },
  base: { size: 16, lineHeight: 24 },
  lg: { size: 18, lineHeight: 28 },
  xl: { size: 20, lineHeight: 28 },
  '2xl': { size: 24, lineHeight: 32 },
  '3xl': { size: 30, lineHeight: 36 },
  '4xl': { size: 36, lineHeight: 40 },
  '5xl': { size: 48, lineHeight: 52 },
};

const LEADING_MULTIPLIERS: Record<string, number> = {
  none: 1,
  tight: 1.25,
  snug: 1.375,
  normal: 1.5,
  relaxed: 1.625,
  loose: 2,
};

function parseLeadingToken(token: string, size: number): number | null {
  if (token in LEADING_MULTIPLIERS) return Math.round(size * LEADING_MULTIPLIERS[token]);
  const arbitrary = /^\[(\d+(?:\.\d+)?)px\]$/.exec(token);
  if (arbitrary) return Number(arbitrary[1]);
  const numeric = /^(\d+(?:\.\d+)?)$/.exec(token);
  if (numeric) return Number(numeric[1]) * 4;
  return null;
}

/**
 * Extracts the resolved base `size` and `lineHeight` from a class list (Uber Base `TYPE_SCALE`
 * tokens like `text-label-md`, standard Tailwind `text-label-sm`, arbitrary `text-label-md`, `leading-*`)
 * and optional inline `style`.
 */
export function classTypeStyle(
  classes: string,
  style?: StyleProp<TextStyle>,
  fallbackSize?: number,
): { size: number; lineHeight: number } | null {
  let size: number | null = null;
  let lineHeight: number | null = null;
  let explicitLeading: string | null = null;

  for (const token of classes.split(/\s+/)) {
    if (!token) continue;
    if (token.startsWith('text-')) {
      const raw = token.slice(5);
      const slashIdx = raw.indexOf('/');
      const sizePart = slashIdx >= 0 ? raw.slice(0, slashIdx) : raw;
      const inlineLeading = slashIdx >= 0 ? raw.slice(slashIdx + 1) : null;

      if (sizePart in TYPE_SCALE) {
        const entry = TYPE_SCALE[sizePart as TypeStyle];
        size = entry.size;
        lineHeight = entry.lineHeight;
        if (inlineLeading) explicitLeading = inlineLeading;
      } else if (sizePart in TAILWIND_TEXT_SCALE) {
        const entry = TAILWIND_TEXT_SCALE[sizePart];
        size = entry.size;
        lineHeight = entry.lineHeight;
        if (inlineLeading) explicitLeading = inlineLeading;
      } else {
        const arbitrary = /^\[(\d+(?:\.\d+)?)px\]$/.exec(sizePart);
        if (arbitrary) {
          size = Number(arbitrary[1]);
          lineHeight = Math.round(size * 1.35);
          if (inlineLeading) explicitLeading = inlineLeading;
        }
      }
    } else if (token.startsWith('leading-')) {
      explicitLeading = token.slice(8);
    }
  }

  const flat = style ? StyleSheet.flatten(style) : undefined;
  if (typeof flat?.fontSize === 'number' && flat.fontSize > 0) {
    size = flat.fontSize;
    lineHeight =
      typeof flat.lineHeight === 'number' && flat.lineHeight > 0
        ? flat.lineHeight
        : Math.round(size * 1.35);
  } else if (typeof flat?.lineHeight === 'number' && flat.lineHeight > 0) {
    lineHeight = flat.lineHeight;
  }

  const resolvedSize = size ?? fallbackSize ?? null;
  if (resolvedSize === null) return null;

  let resolvedLineHeight = lineHeight ?? Math.round(resolvedSize * 1.35);
  if (explicitLeading && !(typeof flat?.lineHeight === 'number' && flat.lineHeight > 0)) {
    const parsed = parseLeadingToken(explicitLeading, resolvedSize);
    if (parsed !== null) resolvedLineHeight = parsed;
  }

  return { size: resolvedSize, lineHeight: resolvedLineHeight };
}

export interface FontScaleOptions {
  maxScale?: number | null;
  allowFontScaling?: boolean;
  style?: StyleProp<TextStyle>;
  fallbackSize?: number;
  /** Omit lineHeight from the clamped style (used for single-line TextInputs). */
  omitLineHeight?: boolean;
}

/**
 * Returns RN font-scaling props plus an explicit clamped fontSize/lineHeight style whenever the
 * device's system fontScale sits outside `[MIN_FONT_SCALE, maxScale]`.
 */
export function useFontScaleLimits(classes: string, options?: FontScaleOptions) {
  const { fontScale } = useWindowDimensions();
  if (options?.allowFontScaling === false) {
    return { props: { allowFontScaling: false as const }, style: null };
  }
  const maxScale =
    options?.maxScale !== undefined && options.maxScale !== null && options.maxScale >= 1
      ? options.maxScale
      : MAX_FONT_SCALE;
  if (fontScale >= MIN_FONT_SCALE && fontScale <= maxScale) {
    return { props: { maxFontSizeMultiplier: maxScale }, style: null };
  }
  const clamped = fontScale < MIN_FONT_SCALE ? MIN_FONT_SCALE : maxScale;
  const type = classTypeStyle(classes, options?.style, options?.fallbackSize);
  if (!type) {
    return { props: { allowFontScaling: false as const }, style: null };
  }
  return {
    props: { allowFontScaling: false as const },
    style: options?.omitLineHeight
      ? { fontSize: type.size * clamped }
      : { fontSize: type.size * clamped, lineHeight: type.lineHeight * clamped },
  };
}

const SIZE_CLASS_RE =
  /^(?:text-(?:\[[\d.]+px\]|(?:display|heading|label|paragraph)-[a-z]+|xs|sm|base|lg|xl|[2-9]xl)(?:\/[\w[\].-]+)?|leading[-].+)$/;

/** The class list without font-size / line-height classes (the capped style sets both). */
export function stripTypeSizeClasses(classes: string): string {
  return classes
    .split(/\s+/)
    .filter((token) => token && !SIZE_CLASS_RE.test(token))
    .join(' ');
}

const ANDROID_TEXT_RESET = Platform.OS === 'android' ? { includeFontPadding: false } : null;

export function AppText({
  variant = 'body',
  className,
  style,
  maxFontSizeMultiplier,
  allowFontScaling,
  ...props
}: AppTextProps) {
  const mergedClasses = cn(VARIANT_CLASSES[variant], className);
  const fontFamily = variant === 'code' ? undefined : resolveSansFontFamily(mergedClasses);
  const scale = useFontScaleLimits(mergedClasses, {
    maxScale: maxFontSizeMultiplier,
    allowFontScaling,
    style,
  });

  // When the size is capped, the size class must go: with both on the Text, Android measured the
  // class size but drew the capped one, so wrapped lines were cut off (e.g. button labels at 200%).
  const textClasses = scale.style ? stripTypeSizeClasses(mergedClasses) : mergedClasses;

  return (
    <Text
      {...props}
      {...scale.props}
      className={textClasses}
      style={[
        ANDROID_TEXT_RESET,
        fontFamily ? { fontFamily, fontWeight: 'normal' } : null,
        style,
        scale.style,
      ]}
    />
  );
}
