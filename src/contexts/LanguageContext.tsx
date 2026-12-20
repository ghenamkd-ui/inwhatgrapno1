import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type AppLanguage = 'ar' | 'en';
export type LanguagePreference = 'auto' | AppLanguage;

const LANGUAGE_STORAGE_KEY = 'inwhatgrap_language';

export function detectDeviceLanguage(): AppLanguage {
  if (typeof navigator === 'undefined') return 'ar';
  const candidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    for (const item of navigator.languages) {
      if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
    }
  }
  if (typeof navigator.language === 'string' && navigator.language.trim()) {
    candidates.push(navigator.language.trim());
  }

  for (const tag of candidates) {
    const lower = tag.toLowerCase();
    if (lower.startsWith('ar')) return 'ar';
    if (lower.startsWith('en')) return 'en';
  }
  // Fallback: non-Arabic devices default to English, Arabic devices to Arabic
  return candidates.length > 0 ? 'en' : 'ar';
}

function readSavedLanguagePreference(): LanguagePreference {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'auto';
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw === 'ar' || raw === 'en' || raw === 'auto') return raw;
  } catch {
    // Ignore storage restrictions
  }
  return 'auto';
}

function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  html.setAttribute('data-app-lang', lang);
  document.title =
    lang === 'ar'
      ? 'inwhatgrap — تواصل اجتماعي، ريلز، دردشة ومكالمات مجانية'
      : 'inwhatgrap — Social Feed, Reels, Chat & Free Calls';
}

interface LanguageContextValue {
  language: AppLanguage;
  deviceLanguage: AppLanguage;
  preference: LanguagePreference;
  isRtl: boolean;
  setPreference: (next: LanguagePreference) => void;
  tr: (ar: string, en: string) => string;
}

const initialDeviceLang = detectDeviceLanguage();
const initialPref = readSavedLanguagePreference();
const initialResolved: AppLanguage = initialPref === 'auto' ? initialDeviceLang : initialPref;
applyDocumentLanguage(initialResolved);

const LanguageContext = createContext<LanguageContextValue>({
  language: initialResolved,
  deviceLanguage: initialDeviceLang,
  preference: initialPref,
  isRtl: initialResolved === 'ar',
  setPreference: () => {},
  tr: (ar, en) => (initialResolved === 'en' ? en : ar),
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = useState<LanguagePreference>(() =>
    readSavedLanguagePreference()
  );
  const [deviceLanguage, setDeviceLanguage] = useState<AppLanguage>(() => detectDeviceLanguage());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncDeviceLanguage = () => setDeviceLanguage(detectDeviceLanguage());
    syncDeviceLanguage();
    window.addEventListener('languagechange', syncDeviceLanguage);
    return () => window.removeEventListener('languagechange', syncDeviceLanguage);
  }, []);

  const setPreference = useCallback((next: LanguagePreference) => {
    setPreferenceState(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        if (next === 'auto') {
          window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        } else {
          window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const language: AppLanguage = preference === 'auto' ? deviceLanguage : preference;
  const isRtl = language === 'ar';

  useEffect(() => {
    applyDocumentLanguage(language);
  }, [language]);

  const tr = useCallback(
    (ar: string, en: string) => (language === 'en' ? en : ar),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      deviceLanguage,
      preference,
      isRtl,
      setPreference,
      tr,
    }),
    [language, deviceLanguage, preference, isRtl, setPreference, tr]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
