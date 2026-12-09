"use client";

import { atom } from "jotai";
import { localStore } from "@/services/storage";
import {
  APP_LANGUAGE_LABELS,
  APP_LOCALES,
  detectBrowserLanguage,
  type AppLanguage,
} from "@/i18n/localization";

export const APP_LANGUAGE_STORAGE_KEY = "app-language";

/**
 * Simplified Chinese is the only shipping locale until the other packs are
 * re-done from the translation workbook.
 *
 * The UI is being built against the zh copy first: every new string is authored
 * in zh, recorded in `the Simplified Chinese translation handbook`, and the remaining
 * locales are filled in one pass later. Defaulting to `en` in the meantime would
 * ship an English shell while the reference work targets Chinese, so the default
 * here is `zh` and the untranslated packs stay dormant.
 */
export const DEFAULT_APP_LANGUAGE: AppLanguage = "zh";

export const appLanguageAtom = atom<AppLanguage>(DEFAULT_APP_LANGUAGE);

const APP_LANGUAGES = Object.keys(APP_LANGUAGE_LABELS) as AppLanguage[];

function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === "string" && (APP_LANGUAGES as readonly string[]).includes(value);
}

function browserLanguage(): AppLanguage {
  return resolveBrowserLanguage();
}

/**
 * Resolve the active OS/browser language on first boot when no manual
 * preference is persisted, mirroring TradingView's system-locale behavior.
 */
export function resolveBrowserLanguage(navigatorLike?: {
  language?: string;
  languages?: readonly string[];
}): AppLanguage {
  const nav =
    navigatorLike ??
    (typeof navigator !== "undefined" ? navigator : undefined);
  if (!nav) return DEFAULT_APP_LANGUAGE;
  const candidates = nav.languages?.length ? nav.languages : [nav.language];
  for (const candidate of candidates) {
    if (candidate?.trim()) return detectBrowserLanguage(candidate);
  }
  return DEFAULT_APP_LANGUAGE;
}

function applyDocumentLanguage(language: AppLanguage): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = APP_LOCALES[language];
}

export const hydrateAppLanguageAtom = atom(null, (_get, set) => {
  const stored = localStore.get<unknown>(APP_LANGUAGE_STORAGE_KEY, null);
  const language = isAppLanguage(stored) ? stored : browserLanguage();
  set(appLanguageAtom, language);
  applyDocumentLanguage(language);
});

export const setAppLanguageAtom = atom(
  null,
  (_get, set, language: AppLanguage) => {
    set(appLanguageAtom, language);
    localStore.set(APP_LANGUAGE_STORAGE_KEY, language);
    applyDocumentLanguage(language);
  },
);
