import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chartSettingsCopy, ENGLISH_COPY } from "../../src/components/chart/settings/chartSettingsCopy";
import { CHART_SETTINGS_TRANSLATIONS } from "../../src/components/chart/settings/chartSettingsTranslations";

test("chart settings precision labels translate while simplified Chinese stays unchanged", () => {
  assert.equal(chartSettingsCopy("en", "15小数"), "15 decimal places");
  assert.equal(chartSettingsCopy("zh", "15小数"), "15小数");
});

test("chart settings use known English labels instead of leaking Chinese strings", () => {
  assert.equal(chartSettingsCopy("en", "标识"), "Logo");
  assert.equal(chartSettingsCopy("en", "ISO日期时间"), "ISO date and time");
});

test("chart settings translate scale labels and preserve dynamic values", () => {
  const cases = [
    ["ja", "価格目盛", "小数点以下15桁", "実体（上昇）"],
    ["ko", "가격 눈금", "소수점 15자리", "몸통 상승"],
    ["vi", "Thang giá", "15 chữ số thập phân", "Thân nến tăng"],
    ["zh-TW", "價格座標", "15位小數", "實體上漲"],
  ] as const;
  for (const [language, scale, precision, direction] of cases) {
    assert.equal(chartSettingsCopy(language, "价格坐标"), scale);
    assert.equal(chartSettingsCopy(language, "15小数"), precision);
    assert.equal(chartSettingsCopy(language, "主体上涨"), direction);
    assert.equal(chartSettingsCopy(language, "1997-09-29"), "1997-09-29");
  }
});

test("chart settings translate new scale controls and keep suffixes", () => {
  assert.equal(chartSettingsCopy("en", "前收线"), "Previous close line");
  assert.equal(chartSettingsCopy("ja", "前收线"), "前日終値ライン");
  assert.equal(chartSettingsCopy("ko", "根K线"), "개 봉");
  assert.equal(chartSettingsCopy("vi", "根K线"), " thanh nến");
  assert.equal(chartSettingsCopy("zh-TW", "根K线"), "根K線");
});

test("every settings dictionary entry has all four translations and preserves placeholders and numbers", () => {
  const languages = ["ja", "ko", "vi", "zh-TW"] as const;
  const sourceKeys = Object.keys(ENGLISH_COPY);
  assert.ok(sourceKeys.length >= 217);
  assert.deepEqual(Object.keys(CHART_SETTINGS_TRANSLATIONS).sort(), [...sourceKeys].sort());

  for (const source of sourceKeys) {
    const values = CHART_SETTINGS_TRANSLATIONS[source];
    assert.equal(values.length, languages.length, source);
    const placeholders = source.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g) ?? [];
    const numbers = source.match(/\d+/g) ?? [];
    for (const [index, language] of languages.entries()) {
      assert.ok(values[index].trim(), `${language}: ${source}`);
      assert.equal(chartSettingsCopy(language, source), values[index], `${language}: ${source}`);
      assert.deepEqual(values[index].match(/\{[A-Za-z][A-Za-z0-9_]*\}/g) ?? [], placeholders, `${language}: ${source}`);
      assert.deepEqual(values[index].match(/\d+/g) ?? [], numbers, `${language}: ${source}`);
    }
  }
});

test("static settings control labels are present in the translation dictionaries", () => {
  const directory = join(__dirname, "../../src/components/chart/settings");
  for (const file of ["ChartSettingsTabContent.tsx", "ChartSettingsDialogShell.tsx", "settingsSelectOptions.ts"]) {
    const source = readFileSync(join(directory, file), "utf8");
    const labels = [...source.matchAll(/(?:label|title|hint|suffix)\s*[=:]\s*["']([^"']+)["']/g),
      ...source.matchAll(/copy\(["']([^"']+)["']\)/g)];
    for (const match of labels) {
      const label = match[1];
      if (!/[\u3400-\u9fff]/.test(label)) continue;
      assert.ok(Object.hasOwn(ENGLISH_COPY, label), `${file}: ${label}`);
      assert.ok(Object.hasOwn(CHART_SETTINGS_TRANSLATIONS, label), `${file}: ${label}`);
    }
  }
});

test("all precision choices and color directions retain their values", () => {
  const languages = ["en", "ja", "ko", "vi", "zh-TW"] as const;
  for (const language of languages) {
    for (let digits = 1; digits <= 15; digits++) {
      assert.deepEqual(chartSettingsCopy(language, `${digits}小数`).match(/\d+/g), [String(digits)]);
    }
    for (const label of ["主体", "边框", "影线", "商品代码颜色", "高低点颜色", "Bid和Ask颜色"]) {
      assert.notEqual(chartSettingsCopy(language, `${label}上涨`), chartSettingsCopy(language, `${label}下跌`));
    }
  }
});

test("unrecognized text remains unchanged for all languages", () => {
  for (const language of ["zh", "en", "ja", "ko", "vi", "zh-TW"] as const) {
    assert.equal(chartSettingsCopy(language, "unknown text {value}"), "unknown text {value}");
  }
});
