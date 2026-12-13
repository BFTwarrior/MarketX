import { createStore } from "jotai";
import { afterEach, expect, test } from "vitest";
import { APP_LOCALES, type AppLanguage } from "@/i18n/localization";
import { appLanguageAtom, hydrateAppLanguageAtom, resolveBrowserLanguage, setAppLanguageAtom } from "./localeStore";

const originalLang = document.documentElement.lang;
afterEach(() => {
  localStorage.clear();
  document.documentElement.lang = originalLang;
});

test("selects the first supported browser preference including explicit English", () => {
  expect(resolveBrowserLanguage({ languages: ["de-DE", "ko-KR", "zh"] })).toBe("ko");
  expect(resolveBrowserLanguage({ languages: ["en-GB", "ja"] })).toBe("en");
  expect(resolveBrowserLanguage({ languages: ["zh-Hant-HK", "zh"] })).toBe("zh-TW");
  expect(resolveBrowserLanguage({ languages: ["kok-IN", "vi-VN"] })).toBe("vi");
  expect(resolveBrowserLanguage({ language: "fr" })).toBe("en");
});

test.each(Object.entries(APP_LOCALES))("persists %s and restores its document tag", (code, tag) => {
  createStore().set(setAppLanguageAtom, code as AppLanguage);
  expect(document.documentElement.lang).toBe(tag);
  document.documentElement.lang = "";
  const restored = createStore();
  restored.set(hydrateAppLanguageAtom);
  expect(restored.get(appLanguageAtom)).toBe(code);
  expect(document.documentElement.lang).toBe(tag);
});
