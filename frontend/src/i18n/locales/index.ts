import type { LocaleCode, LocalePack } from "./types";
import en, { localeMeta as enMeta } from "./en";
import zh, { localeMeta as zhMeta } from "./zh";
import zhTW, { localeMeta as zhTWMeta } from "./zh-TW";
import ja, { localeMeta as jaMeta } from "./ja";
import vi, { localeMeta as viMeta } from "./vi";
import ko, { localeMeta as koMeta } from "./ko";

/**
 * Language registry. Adding a language pack is two steps:
 *   1. add `locales/<code>.ts` (default-exported message table + `localeMeta`);
 *   2. import it here and add one entry to `LOCALE_REGISTRY`.
 *
 * `satisfies Record<string, LocalePack>` verifies every pack has the complete
 * message key set (`Messages`) plus the required metadata.
 */
export const LOCALE_REGISTRY = {
  en: { messages: en, ...enMeta },
  zh: { messages: zh, ...zhMeta },
  "zh-TW": { messages: zhTW, ...zhTWMeta },
  ja: { messages: ja, ...jaMeta },
  vi: { messages: vi, ...viMeta },
  ko: { messages: ko, ...koMeta },
} as const satisfies Record<string, LocalePack>;

export type { LocaleCode, LocaleMeta, LocalePack, Messages } from "./types";

/**
 * Project the registry into a code-keyed record. `Object.fromEntries` cannot
 * preserve the literal key union, so this helper performs the single widening
 * at the registry boundary while keeping every consumer fully typed.
 */
function mapRegistry<T>(select: (pack: LocalePack) => T): Record<LocaleCode, T> {
  return Object.fromEntries(
    Object.entries(LOCALE_REGISTRY).map(([code, pack]) => [code, select(pack)]),
  ) as unknown as Record<LocaleCode, T>;
}

/** Locale code -> message table. */
export const LOCALE_MESSAGES = mapRegistry((pack) => pack.messages);

/** Locale code -> native label, BCP 47 tag and browser prefixes. */
export const LOCALE_DEFINITIONS = mapRegistry((pack) => ({
  label: pack.label,
  locale: pack.locale,
  browserPrefixes: pack.browserPrefixes,
}));

/** Native language names keyed by locale code (preserves registry order). */
export const LOCALE_LABELS = mapRegistry((pack) => pack.label);

/** BCP 47 tags keyed by locale code. */
export const LOCALE_TAGS = mapRegistry((pack) => pack.locale);
