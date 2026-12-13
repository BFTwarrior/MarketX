import { describe, expect, it } from "vitest";
import { ALERT_COPY, ZH_ALERT_COPY } from "./alertCopy";
import { translateLegacyCopy } from "./documentLocalization";
import { LOCALE_MESSAGES } from "./locales";

describe("legacy alert translations", () => {
  it("provides every alert source in each supported language", () => {
    expect(Object.keys(ALERT_COPY).sort()).toEqual(Object.keys(ZH_ALERT_COPY).sort());
    for (const translations of Object.values(ALERT_COPY)) {
      expect(translations).toHaveLength(4);
      expect(translations.every((value) => value.trim().length > 0)).toBe(true);
    }
  });

  it("localizes conditions, notifications and validation through the existing entry point", () => {
    expect(translateLegacyCopy("zh-TW", "Crossing up")).toBe("向上穿越");
    expect(translateLegacyCopy("ja", "Crossing up")).toBe("上抜け");
    expect(translateLegacyCopy("vi", "Crossing up")).toBe("Cắt lên");
    expect(translateLegacyCopy("ko", "Crossing up")).toBe("상향 돌파");
    expect(translateLegacyCopy("ja", "Expiry")).toBe("有効期限");
    expect(translateLegacyCopy("ko", "Condition")).toBe("조건");
    expect(translateLegacyCopy("zh-TW", "Notifications")).toBe("通知");
    expect(translateLegacyCopy("ja", "Plain-text email")).toBe("テキストメール");
    expect(translateLegacyCopy("ko", "Enter a target price greater than zero.")).toBe("0보다 큰 목표 가격을 입력하세요.");
    expect(translateLegacyCopy("zh", "Only once")).toBe("仅一次");
    expect(translateLegacyCopy("en", "Only once")).toBe("Only once");
  });

  it("translates known Japanese sentences and preserves placeholders", () => {
    expect(LOCALE_MESSAGES.ja["copier.validation.stale"]).toBe("イベントの有効期間には 0 より大きいミリ秒数を指定してください。");
    expect(LOCALE_MESSAGES.ja["execution.managed.security"]).not.toBe(LOCALE_MESSAGES.zh["execution.managed.security"]);
    for (const [key, value] of Object.entries(LOCALE_MESSAGES.zh)) {
      const japanese = LOCALE_MESSAGES.ja[key as keyof typeof LOCALE_MESSAGES.ja];
      const placeholders = (text: string) => (text.match(/\{[^{}]+\}/g) ?? []).sort();
      expect(placeholders(japanese ?? "")).toEqual(placeholders(value ?? ""));
    }
  });
});
