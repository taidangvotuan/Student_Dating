import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { en } from "./en";
import { vi, type MessageKey } from "./vi";
import type { Locale, TranslationParams } from "./types";

export const LOCALE_STORAGE_KEY = "student-dating.locale";

const catalogs: Record<Locale, Record<MessageKey, string>> = { vi, en };

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: TranslationParams,
): string {
  const template = catalogs[locale][key] ?? catalogs.vi[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name)
      ? String(params[name])
      : match,
  );
}

export function formatLocaleNumber(value: number, locale: Locale): string {
  return value.toLocaleString(locale === "en" ? "en-US" : "vi-VN");
}

export function readStoredLocale(
  storage?: Pick<Storage, "getItem">,
): Locale {
  try {
    const store =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    const raw = store?.getItem(LOCALE_STORAGE_KEY);
    return raw === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

export function writeStoredLocale(
  locale: Locale,
  storage?: Pick<Storage, "setItem">,
): void {
  try {
    const store =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // localStorage may be unavailable in private browsing or restricted contexts.
  }
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: MessageKey, params?: TranslationParams) => string;
  formatNumber: (value: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => readStoredLocale());

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, "app.title");
  }, [locale]);

  const t = useCallback(
    (key: MessageKey, params?: TranslationParams) =>
      translate(locale, key, params),
    [locale],
  );

  const formatNumber = useCallback(
    (value: number) => formatLocaleNumber(value, locale),
    [locale],
  );

  const value = useMemo(
    () => ({ locale, setLocale, t, formatNumber }),
    [locale, setLocale, t, formatNumber],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return value;
}
