import { create } from 'zustand';

import { kvStorage, STORAGE_KEYS } from '@/lib/storage';

import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from './languages';

interface LanguageState {
  language: LanguageCode;
  setLanguage: (code: LanguageCode) => void;
  hydrate: () => LanguageCode;
}

function readPersistedLanguage(): LanguageCode {
  const stored = kvStorage.getString(STORAGE_KEYS.LANGUAGE_CODE);
  if (isLanguageCode(stored)) return stored;
  // Support legacy JSON-encoded storage if ever written.
  if (stored?.startsWith('{')) {
    try {
      const parsed = JSON.parse(stored) as { state?: { language?: string }; language?: string };
      const candidate = parsed?.state?.language ?? parsed?.language;
      if (isLanguageCode(candidate)) return candidate;
    } catch {
      // ignore
    }
  }
  return DEFAULT_LANGUAGE;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: readPersistedLanguage(),
  setLanguage: (language) => {
    kvStorage.setString(STORAGE_KEYS.LANGUAGE_CODE, language);
    set({ language });
  },
  hydrate: () => {
    const language = readPersistedLanguage();
    set({ language });
    return language;
  },
}));

export function getSelectedLanguage(): LanguageCode {
  return useLanguageStore.getState().language;
}

export function loadSelectedLanguage(): LanguageCode {
  return useLanguageStore.getState().hydrate();
}

export function setSelectedLanguage(code: LanguageCode): void {
  useLanguageStore.getState().setLanguage(code);
}
