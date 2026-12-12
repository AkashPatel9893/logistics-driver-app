export type LanguageCode = 'en' | 'kn' | 'hi' | 'ta' | 'te';

export interface LanguageOption {
  code: LanguageCode;
  /** Language name in English (shown as subtitle). */
  englishName: string;
  /** Language name in its native script (shown as primary title). */
  nativeName: string;
  /** Compact glyph badge shown inside the language picker row. */
  glyph: string;
}

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', englishName: 'English', nativeName: 'English', glyph: 'Aa' },
  { code: 'kn', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ', glyph: 'ಕ' },
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', glyph: 'अ' },
  { code: 'ta', englishName: 'Tamil', nativeName: 'தமிழ்', glyph: 'த' },
  { code: 'te', englishName: 'Telugu', nativeName: 'తెలుగు', glyph: 'తె' },
];

const CODE_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return typeof value === 'string' && CODE_SET.has(value);
}

export function getLanguageOption(code: LanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}
