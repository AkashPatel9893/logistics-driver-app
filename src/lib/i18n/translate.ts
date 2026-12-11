import type { LanguageCode } from './languages';
import { en, type TranslationKey } from './translations/en';
import { hi } from './translations/hi';
import { kn } from './translations/kn';
import { ta } from './translations/ta';
import { te } from './translations/te';

const CATALOGS: Record<LanguageCode, Record<TranslationKey, string>> = {
  en,
  kn,
  hi,
  ta,
  te,
};

export type TranslationParams = Record<string, string | number>;

/** Looks up a localized string with `{{param}}` interpolation and safe fallback to English. */
export function translate(
  code: LanguageCode,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const template = CATALOGS[code]?.[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : '',
  );
}
