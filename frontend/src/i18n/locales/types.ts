import type zh from "./zh";

/**
 * The complete message catalogue, derived from the Simplified Chinese baseline.
 *
 * Keys come from `zh.ts`; values are widened to `string | undefined` so a
 * language may explicitly mark a key as "no translation needed" (with a comment
 * explaining why) while still being required to list the key. A missing key is
 * still a compile error; an explicit `undefined` is the only allowed exception.
 */
export type Messages = { readonly [K in keyof typeof zh]: string | undefined };

/**
 * Every locale code registered in `./index.ts`.
 *
 * The union is derived from the runtime registry, so adding a language file and
 * one registry entry is enough to make the new code available to `translate()`,
 * `AppLanguage`, and every typed consumer.
 */
export type LocaleCode = keyof typeof import("./index").LOCALE_REGISTRY;

/** Static metadata that every language pack exposes next to its messages. */
export interface LocaleMeta {
  /** Native language name shown in the language menu. */
  label: string;
  /** BCP 47 tag used for `<html lang>` and `Intl` formatting. */
  locale: string;
  /** Lowercase `navigator.language` prefixes that should select this locale. */
  browserPrefixes: readonly string[];
}

/** A complete language pack: translated messages plus display metadata. */
export type LocalePack = LocaleMeta & { messages: Messages };
