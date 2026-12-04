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
import { translateDocumentText } from "../../src/i18n/documentLocalization";
import {
  detectBrowserLanguage,
  drawingGroupName,
  drawingToolName,
  TRANSLATION_KEYS,
  translate,
} from "../../src/i18n/localization";
import { DRAWING_TOOL_GROUPS, DRAWING_TOOL_MANIFEST } from "../../src/types/drawingToolManifest";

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
