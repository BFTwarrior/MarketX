import assert from "node:assert/strict";
import test from "node:test";
import { chartSettingsCopy } from "../../src/components/chart/settings/chartSettingsCopy";

test("chart settings precision labels translate while simplified Chinese stays unchanged", () => {
  assert.equal(chartSettingsCopy("en", "15小数"), "15 decimal places");
  assert.equal(chartSettingsCopy("zh", "15小数"), "15小数");
});

test("chart settings use known English labels instead of leaking Chinese strings", () => {
  assert.equal(chartSettingsCopy("en", "标识"), "Logo");
  assert.equal(chartSettingsCopy("en", "ISO日期时间"), "ISO date and time");
});
