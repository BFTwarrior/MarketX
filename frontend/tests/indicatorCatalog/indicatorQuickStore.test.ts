import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  deleteIndicatorTemplate,
  loadFavoriteIndicatorTypes,
  loadSavedIndicatorTemplates,
  saveIndicatorTemplate,
  toggleFavoriteIndicatorType,
} from "../../src/services/indicatorQuickStore";
import type { IndicatorConfig } from "../../src/types";

function installMockWindowStorage() {
  const backing = new Map<string, string>();
  const globalRecord = globalThis as { window?: unknown };
  const previousWindow = globalRecord.window;
  globalRecord.window = {
    localStorage: {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, String(value));
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
    },
  };
  return () => {
    if (previousWindow === undefined) {
      delete globalRecord.window;
    } else {
      globalRecord.window = previousWindow;
    }
  };
}

describe("indicator quick-access store", () => {
  let restoreWindow: () => void;

  beforeEach(() => {
    restoreWindow = installMockWindowStorage();
  });

  afterEach(() => {
    restoreWindow();
  });

  it("persists favorite indicator types and toggles them cleanly", () => {
    assert.deepEqual(loadFavoriteIndicatorTypes(), []);

    assert.deepEqual(toggleFavoriteIndicatorType("  CUSTOM_AVG "), ["CUSTOM_AVG"]);
    assert.deepEqual(toggleFavoriteIndicatorType("CUSTOM_BAND"), ["CUSTOM_AVG", "CUSTOM_BAND"]);
    assert.deepEqual(loadFavoriteIndicatorTypes(), ["CUSTOM_AVG", "CUSTOM_BAND"]);

    assert.deepEqual(toggleFavoriteIndicatorType("CUSTOM_AVG"), ["CUSTOM_BAND"]);
    assert.deepEqual(loadFavoriteIndicatorTypes(), ["CUSTOM_BAND"]);
  });

  it("saves, replaces case-insensitively, and deletes indicator templates", () => {
    const sample: IndicatorConfig[] = [
      {
        id: "ind-1",
        type: "CUSTOM_AVG",
        name: "Trend Avg",
        inputValues: { length: 20 },
        visible: true,
        separatePane: false,
        color: "#2962ff",
        chartScope: { layoutId: "layout-1", chartId: "chart-1" },
      },
    ];

    assert.deepEqual(saveIndicatorTemplate("   ", sample), []);
    assert.deepEqual(saveIndicatorTemplate("Empty", []), []);

    const saved = saveIndicatorTemplate("  Daily Setup ", sample);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, "Daily Setup");
    assert.equal(saved[0].indicators[0].chartScope, undefined);
    assert.equal(loadSavedIndicatorTemplates().length, 1);

    const replaced = saveIndicatorTemplate("daily setup", sample);
    assert.equal(replaced.length, 1);
    assert.equal(replaced[0].name, "daily setup");

    const afterDelete = deleteIndicatorTemplate(replaced[0].id);
    assert.deepEqual(afterDelete, []);
    assert.deepEqual(loadSavedIndicatorTemplates(), []);
  });
});
