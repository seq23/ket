import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocales } from 'expo-localization';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { LOCALES, type Locale } from './catalog';
import { copy, LANGUAGE_TAGS } from './strings';

const storageKey = 'ket:language';

type Preference = Locale | null;
type LanguageState = {
  locale: Locale;
  preference: Preference;
  ready: boolean;
  saving: boolean;
  saveFailed: boolean;
  choose: (value: Preference) => Promise<void>;
};

// Adapted from: keepmyproof src/core/model.ts @ 7155163
function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

const Language = createContext<LanguageState | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const deviceLocales = useLocales();
  const [stored, setStored] = useState<Preference | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const savingPreference = useRef(false);
  const deviceLanguage = deviceLocales.map(({ languageCode }) => languageCode).find(isLocale) ?? 'en';
  const locale = stored === undefined ? 'en' : stored ?? deviceLanguage;

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey).catch(() => null).then((value) => {
      if (active) setStored(isLocale(value) ? value : null);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.lang = LANGUAGE_TAGS[locale];
  }, [locale]);

  async function choose(value: Preference) {
    if (savingPreference.current || stored === undefined) return;
    savingPreference.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      if (value === null) await AsyncStorage.removeItem(storageKey);
      else await AsyncStorage.setItem(storageKey, value);
      setStored(value);
    } catch {
      setSaveFailed(true);
    } finally {
      savingPreference.current = false;
      setSaving(false);
    }
  }

  return (
    <Language.Provider value={{ locale, preference: stored ?? null, ready: stored !== undefined, saving, saveFailed, choose }}>
      {children}
    </Language.Provider>
  );
}

export function useLanguage() {
  const state = useContext(Language);
  if (!state) throw new Error('Missing LanguageProvider');
  const t = useMemo(() => copy(state.locale), [state.locale]);
  return { ...state, t };
}
