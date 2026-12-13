import assert from "node:assert/strict";
import test from "node:test";
import {
  JA_DRAWING_GROUP_NAMES,
  JA_DRAWING_TOOL_NAMES,
  JA_TRANSLATIONS,
  ZH_TW_DRAWING_GROUP_NAMES,
  ZH_TW_DRAWING_TOOL_NAMES,
  ZH_TW_TRANSLATIONS,
} from "../../src/i18n/additionalLocales";
import { chartDataExportCopy } from "../../src/i18n/chartDataExportCopy";
import { translateDocumentText } from "../../src/i18n/documentLocalization";
import { tradeEntryCopy } from "../../src/i18n/tradeEntryCopy";
import { KO_DRAWING_GROUP_NAMES, KO_DRAWING_TOOL_NAMES } from "../../src/i18n/locales/ko/drawingNames";
import {
  detectBrowserLanguage,
  drawingGroupName,
  drawingToolName,
  drawingSectionName,
  drawingSyncModeText,
  indicatorDisplayDescription,
  indicatorDisplayName,
  BUILTIN_INDICATOR_LOCALIZATIONS,
  TRANSLATION_KEYS,
  translate,
} from "../../src/i18n/localization";
import { DRAWING_TOOL_GROUPS, DRAWING_TOOL_MANIFEST } from "../../src/types/drawingToolManifest";

import { LOCALE_MESSAGES, LOCALE_REGISTRY } from "../../src/i18n/locales";

test("Korean locale is registered with complete messages and matching placeholders", () => {
  assert.deepEqual(Object.keys(LOCALE_REGISTRY), ["en", "zh", "zh-TW", "ja", "vi", "ko"]);
  assert.equal(detectBrowserLanguage("ko-KR"), "ko");
  assert.equal(LOCALE_REGISTRY.ko.label, "한국어");

  for (const key of TRANSLATION_KEYS) {
    const value = LOCALE_MESSAGES.ko[key];
    if (!value?.trim()) throw new Error("ko " + key + " has no message");

    const englishPlaceholders = [...(LOCALE_MESSAGES.en[key] ?? "").matchAll(/\{([^{}]+)\}/g)]
      .map((match) => match[1])
      .sort();
    const koreanPlaceholders = [...value.matchAll(/\{([^{}]+)\}/g)]
      .map((match) => match[1])
      .sort();
    assert.deepEqual(koreanPlaceholders, englishPlaceholders, "ko " + key + " placeholders");
  }

  const localeNeutralKeys = new Set(["auth.guest.avatar", "savedLayout.daily", "panel.logSource.mt5"]);
  const untranslatedKeys = TRANSLATION_KEYS.filter(
    (key) => LOCALE_MESSAGES.ko[key] === LOCALE_MESSAGES.en[key] && !localeNeutralKeys.has(key),
  );
  assert.deepEqual(untranslatedKeys, []);

  assert.equal(translate("ko", "language.label"), "언어");
  assert.equal(translate("ko", "chart.ohlc.open"), "시가");
  assert.equal(translate("ko", "chart.ohlc.close"), "종가");
  assert.equal(translate("ko", "chart.pane.buy"), "매수");
  assert.equal(translate("ko", "chart.pane.sell"), "매도");
});


test("Korean drawing, synchronization, indicator, and supporting UI copy is localized", () => {
  for (const entry of DRAWING_TOOL_MANIFEST) {
    assert.ok(KO_DRAWING_TOOL_NAMES[entry.id]?.trim(), "ko " + entry.id);
    assert.notEqual(drawingToolName("ko", entry.id, entry.displayName), entry.displayName);
  }
  for (const group of DRAWING_TOOL_GROUPS) {
    assert.ok(KO_DRAWING_GROUP_NAMES[group.id]?.trim(), "ko " + group.id);
    assert.notEqual(drawingGroupName("ko", group.id, group.label), group.label);
  }

  assert.equal(drawingSectionName("ko", "FIBONACCI"), "피보나치");
  assert.deepEqual(
    drawingSyncModeText("ko", "chart-only", { label: "Chart only", description: "This chart only" }),
    { label: "동기화 안 함", description: "이 차트에만 적용" },
  );

  const koreanIndicators = BUILTIN_INDICATOR_LOCALIZATIONS.ko ?? {};
  const englishIndicators = BUILTIN_INDICATOR_LOCALIZATIONS.en ?? {};
  assert.deepEqual(Object.keys(koreanIndicators).sort(), Object.keys(englishIndicators).sort());
  for (const [type, indicator] of Object.entries(koreanIndicators)) {
    assert.match(indicator.name, /[가-힣]/, "ko indicator name " + type);
    assert.match(indicator.description, /[가-힣]/, "ko indicator description " + type);
    assert.equal(indicatorDisplayName("ko", type), indicator.name);
    assert.equal(indicatorDisplayDescription("ko", type), indicator.description);
  }

  assert.equal(chartDataExportCopy.ko.title, "차트 데이터 내보내기");
  assert.equal(chartDataExportCopy.ko.download, "다운로드");
  assert.equal(tradeEntryCopy.ko.practice, "거래 연습");
  assert.equal(tradeEntryCopy.ko.workbench, "MT5 작업 공간");

  assert.deepEqual(Object.keys(chartDataExportCopy.ko).sort(), Object.keys(chartDataExportCopy.en).sort());
  assert.deepEqual(Object.keys(tradeEntryCopy.ko).sort(), Object.keys(tradeEntryCopy.en).sort());
  for (const value of Object.values(chartDataExportCopy.ko)) {
    assert.ok(value.trim());
    assert.match(value, /[가-힣]/);
  }
  for (const value of Object.values(tradeEntryCopy.ko)) {
    assert.ok(value.trim());
    assert.match(value, /[가-힣]/);
  }
});

test("browser locale detection distinguishes Traditional Chinese and Japanese", () => {
  for (const locale of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant"]) {
    assert.equal(detectBrowserLanguage(locale), "zh-TW", locale);
  }
  assert.equal(detectBrowserLanguage("zh-CN"), "zh");
  assert.equal(detectBrowserLanguage("ja-JP"), "ja");
});

test("Traditional Chinese and Japanese dictionaries cover every active UI key with matching placeholders", () => {
  const tables = [ZH_TW_TRANSLATIONS, JA_TRANSLATIONS];
  for (const table of tables) {
    for (const key of TRANSLATION_KEYS) {
      const value = table[key];
      if (!value?.trim()) throw new Error(`${key} has a translation`);
      const englishPlaceholders = [...(translate("en", key).matchAll(/\{([^{}]+)\}/g))]
        .map((match) => match[1])
        .sort();
      const localizedPlaceholders = [...value.matchAll(/\{([^{}]+)\}/g)]
        .map((match) => match[1])
        .sort();
      assert.deepEqual(localizedPlaceholders, englishPlaceholders, `${key} placeholders`);
    }
  }
  assert.equal(translate("zh-TW", "chart.ohlc.open"), "開盤");
  assert.equal(translate("ja", "chart.ohlc.close"), "終値");
  assert.equal(
    translate("ja", "chartTasks.max", { count: 4 }),
    "最大 4 個のチャートタスク",
  );
});

test("drawing tools and groups have Traditional Chinese and Japanese labels", () => {
  for (const entry of DRAWING_TOOL_MANIFEST) {
    assert.ok(ZH_TW_DRAWING_TOOL_NAMES[entry.id]?.trim(), `zh-TW ${entry.id}`);
    assert.ok(JA_DRAWING_TOOL_NAMES[entry.id]?.trim(), `ja ${entry.id}`);
    assert.notEqual(drawingToolName("zh-TW", entry.id, entry.displayName), entry.displayName);
    assert.notEqual(drawingToolName("ja", entry.id, entry.displayName), entry.displayName);
  }
  for (const group of DRAWING_TOOL_GROUPS) {
    assert.ok(ZH_TW_DRAWING_GROUP_NAMES[group.id]?.trim(), `zh-TW ${group.id}`);
    assert.ok(JA_DRAWING_GROUP_NAMES[group.id]?.trim(), `ja ${group.id}`);
    assert.notEqual(drawingGroupName("zh-TW", group.id, group.label), group.label);
    assert.notEqual(drawingGroupName("ja", group.id, group.label), group.label);
  }
});

test("legacy DOM localization translates known English labels and preserves unmapped user text", () => {
  assert.equal(translateDocumentText("zh-TW", "Chart"), "圖表");
  assert.equal(translateDocumentText("ja", "Chart"), "チャート");
  assert.equal(translateDocumentText("ja", "User-created title"), "User-created title");
});
