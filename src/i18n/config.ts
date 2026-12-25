import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.ts';
import zhTW from './locales/zh-TW';
import ja from './locales/ja';
import ko from './locales/ko';
import { resolveAppCopyLanguage } from './languageLabels';
import { resolveMissingTranslation } from './missingTranslation';
import { isPerfCheckSurface } from '../utils/appSurface';

/*
 * Traditional Chinese fallback for keys the active locale does not contain.
 * The Traditional Chinese bundle is flattened when this module loads into one dotted-key map, which
 * parseMissingKeyHandler reads through resolveMissingTranslation. A repeated
 * path keeps the position of its first write and the value of its last write.
 * Arrays are indexed (`items.0`); empty objects add no keys; other leaves
 * are String(value).
 */
export function flattenLocale(obj: Record<string, any>, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  const visit = (node: Record<string, any>, pathPrefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = pathPrefix ? `${pathPrefix}.${key}` : key;
      if (typeof value === 'object' && value !== null) {
        visit(value, path);
      } else {
        result[path] = String(value);
      }
    }
  };
  visit(obj, prefix);
  return result;
}

const ZH_TW_FALLBACKS: Record<string, string> = flattenLocale(zhTW);

export const SUPPORTED_APP_LANGUAGES = ['en', 'zh-TW', 'ja', 'ko'] as const;
type AppLanguage = typeof SUPPORTED_APP_LANGUAGES[number];
export type AppLanguagePreference = 'system' | AppLanguage;
export const APP_LANGUAGE_STORAGE_KEY = 'folia_app_language';

export const isSupportedManualLanguage = (value: string | null | undefined): value is AppLanguage => (
  SUPPORTED_APP_LANGUAGES.some(language => language === value)
);

export const normalizeSupportedLanguage = (value: string | null | undefined): AppLanguage => (
  resolveAppCopyLanguage(value)
);

export const readStoredAppLanguagePreference = (): AppLanguagePreference => {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = localStorage.getItem(APP_LANGUAGE_STORAGE_KEY);
    if (saved === 'system' || isSupportedManualLanguage(saved)) return saved;
    if (saved && /^(?:zh|ja|ko|in|id|vi)(?:-|_|$)/i.test(saved)) {
      const migrated = normalizeSupportedLanguage(saved);
      try { localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, migrated); } catch { /* read-only storage */ }
      return migrated;
    }
  } catch { /* storage may be blocked in the browser */ }
  return 'system';
};

const initialLanguagePreference = readStoredAppLanguagePreference();

/*
 * The language detector used to cache whatever it resolved under `i18nextLng`, and that
 * cache outranked the system language on every later start, so "follow system" stuck on
 * the first language it ever saw. The preference has lived in folia_app_language since
 * 0af872ca and nothing reads the old key any more; drop the leftover.
 */
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('i18nextLng');
  } catch {
    // Storage can be unavailable (privacy mode); the stale key is harmless when ignored.
  }
}

const syncDocumentLanguage = (value: string | null | undefined) => {
  if (typeof document === 'undefined') {
    return;
  }

  document.documentElement.lang = isSupportedManualLanguage(value) ? value : normalizeSupportedLanguage(value);
};

/*
 * Startup and the Settings "follow system" switch both go through this, so a system
 * language maps to the same installed bundle either way (including zh-HK → zh-TW).
 */
const detectSystemLanguage = (): Exclude<AppLanguagePreference, 'system'> => (
  normalizeSupportedLanguage(typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language) : 'en')
);

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      'zh-TW': { translation: zhTW },
      ja: { translation: ja },
      ko: { translation: ko },
    },
    fallbackLng: 'en',
    parseMissingKeyHandler: (key: string, defaultValue?: string): string => (
      resolveMissingTranslation(ZH_TW_FALLBACKS, key, defaultValue)
    ),
    supportedLngs: [...SUPPORTED_APP_LANGUAGES],
    lng: initialLanguagePreference === 'system' ? detectSystemLanguage() : initialLanguagePreference,
    interpolation: {
      escapeValue: false
    }
  });

/*
 * The Electron main process keeps its own tiny locale table for the tray menu and
 * native dialogs, and only learns the language through this IPC call. Pushing on every
 * `languageChanged` plus once at startup means a `system` preference reaches the tray
 * too, instead of only manual switches made in Settings.
 */
const pushLocaleToMainProcess = (value: string | null | undefined) => {
  // The performance check's window only reads the language; the main window tells the main process.
  if (typeof window === 'undefined' || isPerfCheckSurface) {
    return;
  }

  void window.electron?.setAppLocale?.(isSupportedManualLanguage(value) ? value : normalizeSupportedLanguage(value));
};

i18n.on('languageChanged', lng => {
  syncDocumentLanguage(lng);
  pushLocaleToMainProcess(lng);
});

syncDocumentLanguage(i18n.resolvedLanguage ?? i18n.language);
pushLocaleToMainProcess(i18n.resolvedLanguage ?? i18n.language);

export const applyAppLanguagePreference = async (
  preference: AppLanguagePreference
): Promise<Exclude<AppLanguagePreference, 'system'>> => {
  const safePreference = preference === 'system' || isSupportedManualLanguage(preference)
    ? preference : normalizeSupportedLanguage(preference);
  if (typeof window !== 'undefined') {
    try { localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, safePreference); } catch { /* apply without saving */ }
  }

  const nextLanguage = safePreference === 'system' ? detectSystemLanguage() : safePreference;
  await i18n.changeLanguage(nextLanguage);
  if (typeof window !== 'undefined') {
    await window.electron?.setAppLocale?.(nextLanguage);
  }
  return nextLanguage;
};

export default i18n;
