import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Language, TranslationKey, TRANSLATIONS } from '../i18n/translations';
import { api } from '../lib/api';

const STORAGE_KEY = 'caretrack_language';

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language, persistServer?: boolean) => Promise<void>;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'te' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback(async (lang: Language, persistServer = true) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage access errors
    }
    if (persistServer) {
      const token = localStorage.getItem('caretrack_session_token');
      if (token) {
        try {
          await api.patch('/auth/language', { language: lang });
        } catch {
          // Keep client preference even if offline or unauthenticated
        }
      }
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => {
      return TRANSLATIONS[language][key] ?? TRANSLATIONS.en[key] ?? key;
    },
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return ctx;
}
