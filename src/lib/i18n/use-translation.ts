import { getLanguageOption, type LanguageCode, type LanguageOption } from './languages';
import { useLanguageStore } from './language-store';
import { translate, type TranslationParams } from './translate';
import type { TranslationKey } from './translations/en';

export interface UseTranslationResult {
  language: LanguageCode;
  languageOption: LanguageOption;
  t: (key: TranslationKey, params?: TranslationParams) => string;
}

/** Reactive translation hook — re-renders live the instant the partner switches languages. */
export function useTranslation(): UseTranslationResult {
  const language = useLanguageStore((s) => s.language);
  const languageOption = getLanguageOption(language);
  const t = (key: TranslationKey, params?: TranslationParams) => translate(language, key, params);
  return { language, languageOption, t };
}
