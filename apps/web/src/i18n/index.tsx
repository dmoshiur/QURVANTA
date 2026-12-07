import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PartialLocalizedText, SupportedLanguage } from '@qurvanta/shared';
import { DICTIONARIES, LANGUAGE_LIST, type TranslationDict } from './translations';

const LANG_STORAGE_KEY = 'qurvanta_lang';

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: TranslationDict;
  loc: (text?: PartialLocalizedText | Record<string, string> | string | null) => string;
  languages: typeof LANGUAGE_LIST;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLanguage(): SupportedLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY) as SupportedLanguage | null;
    if (saved && saved in DICTIONARIES) return saved;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined') {
    const code = (navigator.language || 'en').slice(0, 2).toLowerCase() as SupportedLanguage;
    if (code in DICTIONARIES) return code;
  }
  return 'en';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLangState] = useState<SupportedLanguage>(detectInitialLanguage);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLangState(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    document.documentElement.lang = lang;
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const loc = useCallback(
    (text?: PartialLocalizedText | Record<string, string> | string | null): string => {
      if (!text) return '';
      if (typeof text === 'string') return text;
      const rec = text as Record<string, string | undefined>;
      return rec[language] || rec.en || Object.values(rec).find(Boolean) || '';
    },
    [language],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: DICTIONARIES[language] || DICTIONARIES.en,
      loc,
      languages: LANGUAGE_LIST,
    }),
    [language, setLanguage, loc],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
