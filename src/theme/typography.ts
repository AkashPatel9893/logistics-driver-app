/**
 * Shared RYNO type scale (matching Customer App's Uber Base typography 1.0).
 * Classes live in `src/global.css` (`text-heading-sm`, `text-label-md`, `text-paragraph-sm`, ...).
 */
export const TYPE_SCALE = {
  'display-lg': { size: 96, lineHeight: 112 },
  'display-md': { size: 52, lineHeight: 64 },
  'display-sm': { size: 44, lineHeight: 52 },
  'display-xs': { size: 36, lineHeight: 44 },
  'heading-xxl': { size: 40, lineHeight: 52 },
  'heading-xl': { size: 36, lineHeight: 44 },
  'heading-lg': { size: 32, lineHeight: 40 },
  'heading-md': { size: 28, lineHeight: 36 },
  'heading-sm': { size: 24, lineHeight: 32 },
  'heading-xs': { size: 20, lineHeight: 28 },
  'label-lg': { size: 18, lineHeight: 24 },
  'label-md': { size: 16, lineHeight: 20 },
  'label-sm': { size: 14, lineHeight: 18 },
  'label-xs': { size: 12, lineHeight: 16 },
  'paragraph-lg': { size: 18, lineHeight: 28 },
  'paragraph-md': { size: 16, lineHeight: 24 },
  'paragraph-sm': { size: 14, lineHeight: 20 },
  'paragraph-xs': { size: 12, lineHeight: 20 },
} as const;

export type TypeStyle = keyof typeof TYPE_SCALE;

export const WEIGHT_FONT_MAP: Record<string, string> = {
  'font-black': 'PlusJakartaSans_800ExtraBold',
  'font-extrabold': 'PlusJakartaSans_800ExtraBold',
  'font-bold': 'PlusJakartaSans_700Bold',
  'font-semibold': 'PlusJakartaSans_600SemiBold',
  'font-medium': 'PlusJakartaSans_500Medium',
  'font-normal': 'PlusJakartaSans_400Regular',
};

export function resolveSansFontFamily(classes: string): string | undefined {
  if (/\bfont-mono\b/.test(classes)) return undefined;
  let fontFamily = 'PlusJakartaSans_400Regular';
  for (const token of classes.split(/\s+/)) {
    const mapped = WEIGHT_FONT_MAP[token];
    if (mapped) fontFamily = mapped;
  }
  return fontFamily;
}
