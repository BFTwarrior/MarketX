import assert from "node:assert/strict";
import test from "node:test";
import { createStore } from "jotai";
import {
  CHART_STYLE_MENU_GROUPS,
  chartStyleAvailability,
  isRenderableChartStyle,
} from "../../src/components/toolbar/chartStyleCatalog";
import {
  CHART_CHART_STYLES,
  DEFAULT_CHART_SETTINGS,
  migrateChartSettingsToTradingViewDefaults,
  sanitizeChartSettings,
} from "../../src/store/chartSettingsModel";

type ChartSettingsStoreModule = typeof import("../../src/store/chartSettingsStore");

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const backing = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
}

function withMockedLocalStorage<T>(storage: Storage, run: (loadFreshStore: () => ChartSettingsStoreModule) => T): T {
  const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storeModulePath = require.resolve("../../src/store/chartSettingsStore");
  const loadFreshStore = (): ChartSettingsStoreModule => {
    delete require.cache[storeModulePath];
    return require(storeModulePath) as ChartSettingsStoreModule;
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { localStorage: storage },
  });
  try {
    return run(loadFreshStore);
  } finally {
    delete require.cache[storeModulePath];
    if (previousDescriptor) {
      Object.defineProperty(globalThis, "window", previousDescriptor);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
}

test("sanitizeChartSettings preserves supported values and rejects invalid values", () => {
  const safe = sanitizeChartSettings({
    symbol: { upColor: "#123456", downColor: "not-a-color" },
    scales: { mode: "percent" },
    appearance: {
      vertGridVisible: false,
      vertGridColor: "#abcdef",
      horzGridVisible: "false",
      horzGridColor: "#12345g",
    },
  });

  assert.equal(safe.symbol.upColor, "#123456");
  assert.equal(safe.symbol.downColor, DEFAULT_CHART_SETTINGS.symbol.downColor);
  assert.equal(safe.scales.mode, "percent");
  assert.equal(safe.appearance.vertGridVisible, false);
  assert.equal(safe.appearance.vertGridColor, "#abcdef");
  assert.equal(safe.appearance.horzGridVisible, true);
  assert.equal(safe.appearance.horzGridColor, DEFAULT_CHART_SETTINGS.appearance.horzGridColor);

  const safeWithAlpha = sanitizeChartSettings({
    symbol: { upColor: "#08998180", downColor: "#f23645cc" },
    appearance: {
      vertGridColor: "rgba(32, 41, 56, 0.7)",
      horzGridColor: "#202938ff",
    },
  });
  assert.equal(safeWithAlpha.symbol.upColor, "#08998180");
  assert.equal(safeWithAlpha.symbol.downColor, "#f23645cc");
  assert.equal(safeWithAlpha.appearance.vertGridColor, "rgba(32, 41, 56, 0.7)");
  assert.equal(safeWithAlpha.appearance.horzGridColor, "#202938ff");
});

test("TradingView defaults reset grid and crosshair styles without changing other defaults", () => {
  const migrated = migrateChartSettingsToTradingViewDefaults();
  assert.equal(migrated.appearance.vertGridStyle, "dotted");
  assert.equal(migrated.appearance.horzGridStyle, "dotted");
  assert.equal(migrated.appearance.crosshairStyle, "dashed");
  assert.equal(migrated.scales.barCountdownVisible, true);
  assert.deepEqual(migrated.symbol, DEFAULT_CHART_SETTINGS.symbol);
  assert.deepEqual(migrated.trading, DEFAULT_CHART_SETTINGS.trading);
  assert.deepEqual(migrated.appearance, DEFAULT_CHART_SETTINGS.appearance);
});

test("shared chartSettingsAtom synchronizes chart style writes across toolbar and settings subscribers", () => {
  const storage = createMemoryStorage();
  withMockedLocalStorage(storage, (loadFreshStore) => {
    const { chartSettingsAtom, saveChartSettingsAtom } = loadFreshStore();
    const store = createStore();
    const observedStyles: string[] = [];
    const unsubscribe = store.sub(chartSettingsAtom, () => {
      observedStyles.push(store.get(chartSettingsAtom).symbol.style);
    });

    const initial = store.get(chartSettingsAtom);
    assert.equal(initial.symbol.style, "candles");

    // Simulate topbar ChartStyleMenu / QuickChartStyleSwitcher write.
    store.set(saveChartSettingsAtom, {
      ...initial,
      symbol: { ...initial.symbol, style: "hollowCandles" },
    });
    // Simulate ChartSettingsDialog confirm write reading the updated shared atom.
    const afterToolbar = store.get(chartSettingsAtom);
    store.set(saveChartSettingsAtom, {
      ...afterToolbar,
      symbol: { ...afterToolbar.symbol, style: "heikinAshi" },
    });

    assert.deepEqual(observedStyles, ["hollowCandles", "heikinAshi"]);
    assert.equal(store.get(chartSettingsAtom).symbol.style, "heikinAshi");
    assert.equal(store.get(chartSettingsAtom).scales.timeZone, initial.scales.timeZone);
    unsubscribe();
  });
});

test("saveChartSettingsAtom persists selected chart style and restores it on reload", () => {
  const storage = createMemoryStorage();
  withMockedLocalStorage(storage, (loadFreshStore) => {
    const firstModule = loadFreshStore();
    const firstStore = createStore();
    const current = firstStore.get(firstModule.chartSettingsAtom);

    firstStore.set(firstModule.saveChartSettingsAtom, {
      ...current,
      symbol: { ...current.symbol, style: "hlcArea" },
    });

    const persistedRaw = storage.getItem("marketlens.chart-settings.v1");
    assert.ok(persistedRaw);
    const persisted = JSON.parse(persistedRaw) as { symbol?: { style?: string } };
    assert.equal(persisted.symbol?.style, "hlcArea");

    // Reload module on the same localStorage backing to simulate browser reload.
    const reloadedModule = loadFreshStore();
    const reloadedStore = createStore();
    assert.equal(reloadedStore.get(reloadedModule.chartSettingsAtom).symbol.style, "hlcArea");
  });
});

test("invalid chart style falls back safely to candles on save and reload", () => {
  const storage = createMemoryStorage();
  withMockedLocalStorage(storage, (loadFreshStore) => {
    const mod = loadFreshStore();
    const store = createStore();
    const baseline = store.get(mod.chartSettingsAtom);

    store.set(mod.saveChartSettingsAtom, {
      ...baseline,
      symbol: {
        ...baseline.symbol,
        style: "not-a-valid-style",
        body: { ...baseline.symbol.body, up: "#112233" },
      },
    });

    assert.equal(store.get(mod.chartSettingsAtom).symbol.style, "candles");
    assert.equal(store.get(mod.chartSettingsAtom).symbol.upColor, "#112233");

    storage.setItem(
      "marketlens.chart-settings.v1",
      JSON.stringify({ symbol: { style: "bogusStyle", downColor: "#445566" } }),
    );
    const reloaded = loadFreshStore();
    const reloadedStore = createStore();
    assert.equal(reloadedStore.get(reloaded.chartSettingsAtom).symbol.style, "candles");
    assert.equal(reloadedStore.get(reloaded.chartSettingsAtom).symbol.downColor, "#445566");
  });
});

test("renderable chart styles from the shared catalog round-trip cleanly through saveChartSettingsAtom", () => {
  const storage = createMemoryStorage();
  withMockedLocalStorage(storage, (loadFreshStore) => {
    const { chartSettingsAtom, saveChartSettingsAtom } = loadFreshStore();
    const store = createStore();
    const catalogIds = CHART_STYLE_MENU_GROUPS.flat();

    assert.deepEqual(new Set(catalogIds), new Set(CHART_CHART_STYLES));
    for (const id of catalogIds) {
      if (!isRenderableChartStyle(id)) {
        assert.notEqual(chartStyleAvailability(id), "renderable");
        continue;
      }
      const prev = store.get(chartSettingsAtom);
      store.set(saveChartSettingsAtom, {
        ...prev,
        symbol: { ...prev.symbol, style: id },
      });
      assert.equal(store.get(chartSettingsAtom).symbol.style, id);
    }
  });
});
