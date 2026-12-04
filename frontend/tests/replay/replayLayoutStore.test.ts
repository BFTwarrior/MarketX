import assert from "node:assert/strict";
import test from "node:test";
import { createStore } from "jotai/vanilla";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  chartCountForPreset,
  createInitialChartPanes,
  dropSymbolOnChartPaneAtom,
  initializePanesForPreset,
  normalizePersistedChartWorkspaceLayout,
  replayLayoutModeAtom,
  replayTracksForBackend,
  replayTracksForLayout,
  restoreChartLayoutStateAtom,
  chartSyncOptionsAtom,
  setChartSyncOptionAtom,
  setChartLayoutPresetAtom,
  setReplayLayoutModeAtom,
  syncActiveChartPaneAtom,
  updatePaneSelection,
  visibleChartSlots,
  type ChartLayoutPreset,
} from "../../src/store/replayLayoutStore";

test("top replay scope choices select active-only or all visible tracks and collapse safely to one chart",()=>{
  const store=createStore();
  store.set(setChartLayoutPresetAtom,"two_horizontal");
  store.set(setReplayLayoutModeAtom,"all_charts");
  assert.equal(store.get(replayLayoutModeAtom),"all_charts");
  const panes=normalizePersistedChartWorkspaceLayout({version:1,chartLayoutPreset:"two_horizontal",replayLayoutMode:"all_charts",activeChartSlot:1,chartPanes:[{slot:0,symbol:"BTCUSDT",timeframe:"5m",initialized:true},{slot:1,symbol:"BTCUSDT",timeframe:"1m",initialized:true}]},{symbol:"BTCUSDT",timeframe:"1m"})!.chartPanes;
  const selection={symbol:"BTCUSDT",chartTimeframe:"1m" as const,slot:1};
  assert.equal(replayTracksForLayout(store.get(replayLayoutModeAtom),"two_horizontal",selection,panes,1).length,2);
  store.set(setReplayLayoutModeAtom,"single_chart");
  assert.deepEqual(replayTracksForLayout(store.get(replayLayoutModeAtom),"two_horizontal",selection,panes,1).map(t=>t.slot),[1]);
  store.set(setReplayLayoutModeAtom,"all_charts");
  store.set(setChartLayoutPresetAtom,"single");
  assert.equal(store.get(replayLayoutModeAtom),"single_chart");
});

test("layout presets expose the TradingView slot order", () => {
  assert.equal(chartCountForPreset("single"), 1);
  assert.deepEqual(visibleChartSlots("two_horizontal"), [0, 1]);
  assert.deepEqual(visibleChartSlots("two_vertical"), [0, 1]);
  assert.deepEqual(visibleChartSlots("grid_2x2"), [0, 1, 2, 3]);
});

test("expanding initializes new panes from active and shrinking preserves hidden panes", () => {
  const seeded = updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  });
  const expanded = initializePanesForPreset(seeded, "grid_2x2", 0);
  assert.deepEqual(
    expanded.map(({ symbol, timeframe, initialized }) => ({
      symbol,
      timeframe,
      initialized,
    })),
    Array.from({ length: 4 }, () => ({
      symbol: "EURUSD",
      timeframe: "15m",
      initialized: true,
    })),
  );

  const customized = updatePaneSelection(expanded, 3, {
    symbol: "XAUUSD",
    timeframe: "1H",
  });
  const shrunk = initializePanesForPreset(customized, "single", 0);
  assert.equal(shrunk[3]?.symbol, "XAUUSD");
  assert.equal(shrunk[3]?.timeframe, "1H");
});

test("all-charts replay creates one ordered track per slot with independent markets", () => {
  let panes = initializePanesForPreset(
    updatePaneSelection(createInitialChartPanes(), 0, {
      symbol: "EURUSD",
      timeframe: "15m",
    }),
    "grid_2x2",
    0,
  );
  panes = updatePaneSelection(panes, 1, { symbol: "GBPUSD", timeframe: "1H" });
  const tracks = replayTracksForLayout("all_charts", "grid_2x2", {
    symbol: "EURUSD",
    chartTimeframe: "15m",
  }, panes);
  assert.equal(chartCountForPreset("grid_2x2"), 4);
  assert.deepEqual(tracks.map((track) => track.slot), [0, 1, 2, 3]);
  assert.deepEqual(tracks[1], {
    slot: 1,
    symbol: "GBPUSD",
    chartTimeframe: "1H",
  });
});

test("current-chart replay targets the active chart slot", () => {
  const tracks = replayTracksForLayout("single_chart", "grid_2x2", {
    symbol: "EURUSD",
    chartTimeframe: "15m",
    slot: 2,
  }, [], 2);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0]?.slot, 2);
  assert.equal(replayTracksForBackend("single_chart", tracks)[0]?.slot, 2);
});

test("all-chart backend tracks keep pane slots after unavailable siblings are removed", () => {
  const layouts: ChartLayoutPreset[] = [
    "two_horizontal",
    "two_vertical",
    "grid_2x2",
  ];
  for (const preset of layouts) {
    const tracks = replayTracksForLayout(
      "all_charts",
      preset,
      { symbol: "USDINR", chartTimeframe: "15m", slot: 1 },
      initializePanesForPreset(
        updatePaneSelection(createInitialChartPanes(), 0, {
          symbol: "ADAUSD",
          timeframe: "15m",
        }),
        preset,
        1,
      ),
      1,
    );
    const withoutFirstPane = tracks.filter((track) => track.slot !== 0);
    assert.deepEqual(
      replayTracksForBackend("all_charts", withoutFirstPane).map((track) => track.slot),
      visibleChartSlots(preset).filter((slot) => slot !== 0),
      preset,
    );
  }
});

test("expanding to multi-chart keeps Current chart Replay until All charts is explicit", () => {
  const store = createStore();
  store.set(chartPanesAtom, updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  }));
  store.set(setChartLayoutPresetAtom, "grid_2x2");
  assert.equal(store.get(chartLayoutPresetAtom), "grid_2x2");
  assert.equal(store.get(replayLayoutModeAtom), "single_chart");

  store.set(dropSymbolOnChartPaneAtom, {
    slot: 2,
    selection: { symbol: "XAUUSD", timeframe: "1H" },
  });
  assert.equal(store.get(activeChartSlotAtom), 2);
  assert.equal(store.get(chartPanesAtom)[0]?.symbol, "EURUSD");
  assert.equal(store.get(chartPanesAtom)[2]?.symbol, "XAUUSD");
  assert.equal(store.get(chartPanesAtom)[2]?.timeframe, "1H");
});

test("syncing an unchanged active pane preserves pane identity", () => {
  const store = createStore();
  store.set(chartPanesAtom, updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  }));
  const before = store.get(chartPanesAtom);

  store.set(syncActiveChartPaneAtom, {
    symbol: " EURUSD ",
    timeframe: "15m",
  });

  assert.strictEqual(store.get(chartPanesAtom), before);
});

test("invalid timeframe and non-boolean sync values leave workspace state unchanged", () => {
  const store = createStore();
  store.set(chartPanesAtom, updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  }));
  const beforePanes = store.get(chartPanesAtom);
  const beforeOptions = store.get(chartSyncOptionsAtom);
  store.set(syncActiveChartPaneAtom, {
    symbol: "XAUUSD",
    timeframe: "not-a-timeframe" as never,
  });
  store.set(setChartSyncOptionAtom, {
    key: "symbol",
    enabled: "yes" as never,
  });
  assert.strictEqual(store.get(chartPanesAtom), beforePanes);
  assert.strictEqual(store.get(chartSyncOptionsAtom), beforeOptions);
});

test("chart sync options default to crosshair only and persist through workspace layouts", () => {
  const store = createStore();
  assert.deepEqual(store.get(chartSyncOptionsAtom), {
    symbol: false,
    timeframe: false,
    crosshair: true,
    time: false,
    dateRange: false,
  });
  store.set(setChartSyncOptionAtom, { key: "symbol", enabled: true });
  store.set(setChartSyncOptionAtom, { key: "dateRange", enabled: true });
  const saved = normalizePersistedChartWorkspaceLayout(
    {
      version: 1,
      chartLayoutPreset: "two_horizontal",
      replayLayoutMode: "single_chart",
      chartPanes: [],
      activeChartSlot: 0,
      alertChartOwners: {},
      chartSyncOptions: store.get(chartSyncOptionsAtom),
    },
    { symbol: "EURUSD", timeframe: "15m" },
  );
  assert.deepEqual(saved?.chartSyncOptions, {
    symbol: true,
    timeframe: false,
    crosshair: true,
    time: false,
    dateRange: true,
  });
});

test("legacy layouts restore the sync defaults", () => {
  const saved = normalizePersistedChartWorkspaceLayout(
    {
      version: 1,
      chartLayoutPreset: "two_vertical",
      replayLayoutMode: "single_chart",
      chartPanes: [],
      activeChartSlot: 0,
      alertChartOwners: {},
    },
    { symbol: "EURUSD", timeframe: "15m" },
  );
  assert.deepEqual(saved?.chartSyncOptions, {
    symbol: false,
    timeframe: false,
    crosshair: true,
    time: false,
    dateRange: false,
  });
});

test("restoring a saved layout applies its options and missing legacy options reset to defaults", () => {
  const store = createStore();
  store.set(restoreChartLayoutStateAtom, {
    preset: "two_horizontal",
    replayMode: "single_chart",
    fallback: { symbol: "EURUSD", timeframe: "15m" },
    chartSyncOptions: { symbol: true, timeframe: false, crosshair: false, time: true, dateRange: true },
  });
  assert.deepEqual(store.get(chartSyncOptionsAtom), {
    symbol: true,
    timeframe: false,
    crosshair: false,
    time: true,
    dateRange: true,
  });
  store.set(restoreChartLayoutStateAtom, {
    preset: "single",
    replayMode: "single_chart",
    fallback: { symbol: "EURUSD", timeframe: "15m" },
  });
  assert.deepEqual(store.get(chartSyncOptionsAtom), {
    symbol: false,
    timeframe: false,
    crosshair: true,
    time: false,
    dateRange: false,
  });
});

test("symbol and timeframe synchronization follows active pane edits only when enabled", () => {
  const store = createStore();
  store.set(chartPanesAtom, updatePaneSelection(createInitialChartPanes(), 0, {
    symbol: "EURUSD",
    timeframe: "15m",
  }));
  store.set(setChartLayoutPresetAtom, "two_horizontal");
  store.set(chartPanesAtom, updatePaneSelection(store.get(chartPanesAtom), 1, {
    symbol: "GBPUSD",
    timeframe: "1H",
  }));

  store.set(syncActiveChartPaneAtom, { symbol: "USDJPY", timeframe: "5m" });
  assert.deepEqual(store.get(chartPanesAtom).slice(0, 2).map(({ symbol, timeframe }) => ({ symbol, timeframe })), [
    { symbol: "USDJPY", timeframe: "5m" },
    { symbol: "GBPUSD", timeframe: "1H" },
  ]);

  store.set(setChartSyncOptionAtom, { key: "symbol", enabled: true });
  store.set(syncActiveChartPaneAtom, { symbol: "XAUUSD", timeframe: "5m" });
  assert.deepEqual(store.get(chartPanesAtom).slice(0, 2).map(({ symbol, timeframe }) => ({ symbol, timeframe })), [
    { symbol: "XAUUSD", timeframe: "5m" },
    { symbol: "XAUUSD", timeframe: "1H" },
  ]);

  store.set(setChartSyncOptionAtom, { key: "timeframe", enabled: true });
  store.set(syncActiveChartPaneAtom, { symbol: "XAUUSD", timeframe: "3m" });
  assert.equal(store.get(chartPanesAtom)[1]?.timeframe, "3m");
  store.set(setChartSyncOptionAtom, { key: "timeframe", enabled: false });
  store.set(syncActiveChartPaneAtom, { symbol: "XAUUSD", timeframe: "15m" });
  assert.equal(store.get(chartPanesAtom)[1]?.timeframe, "3m");

  store.set(activeChartSlotAtom, 1);
  assert.equal(store.get(chartPanesAtom)[0]?.symbol, "XAUUSD");
  assert.equal(store.get(chartPanesAtom)[1]?.timeframe, "3m");
});

test("persisted workspace restores four panes, Replay scope, active slot, and alert owners", () => {
  const workspace = normalizePersistedChartWorkspaceLayout(
    {
      version: 1,
      chartLayoutPreset: "grid_2x2",
      replayLayoutMode: "all_charts",
      chartPanes: [
        { id: "main", slot: 0, symbol: "EURUSD", timeframe: "15m", initialized: true },
        { id: "chart-2", slot: 1, symbol: "GBPUSD", timeframe: "1H", initialized: true },
        { id: "chart-3", slot: 2, symbol: "USDJPY", timeframe: "5m", initialized: true },
        { id: "chart-4", slot: 3, symbol: "XAUUSD", timeframe: "4H", initialized: true },
      ],
      activeChartSlot: 3,
      alertChartOwners: { "alert-1": "main" },
    },
    { symbol: "EURUSD", timeframe: "15m" },
  );
  assert.equal(workspace?.chartLayoutPreset, "grid_2x2");
  assert.equal(workspace?.chartPanes.length, 4);
  assert.equal(workspace?.chartPanes[3]?.symbol, "XAUUSD");
  assert.equal(workspace?.activeChartSlot, 3);
  assert.equal(workspace?.replayLayoutMode, "all_charts");
  assert.deepEqual(workspace?.alertChartOwners, { "alert-1": "main" });
});

test("drop and restore use the visible slots of every supported layout", () => {
  const layouts: Array<[ChartLayoutPreset, number]> = [
    ["single", 1],
    ["two_horizontal", 2],
    ["two_vertical", 2],
    ["grid_2x2", 4],
  ];
  for (const [preset, count] of layouts) {
    const store = createStore();
    store.set(chartPanesAtom, updatePaneSelection(createInitialChartPanes(), 0, {
      symbol: "EURUSD",
      timeframe: "15m",
    }));
    store.set(setChartLayoutPresetAtom, preset);
    const targetSlot = count - 1;
    store.set(dropSymbolOnChartPaneAtom, {
      slot: targetSlot,
      selection: { symbol: `TARGET${count}`, timeframe: "1H" },
    });
    assert.equal(store.get(activeChartSlotAtom), targetSlot, preset);
    assert.equal(
      store.get(chartPanesAtom)[targetSlot]?.symbol,
      `TARGET${count}`,
      preset,
    );

    const restored = normalizePersistedChartWorkspaceLayout(
      {
        version: 1,
        chartLayoutPreset: preset,
        replayLayoutMode: count > 1 ? "all_charts" : "single_chart",
        chartPanes: store.get(chartPanesAtom),
        activeChartSlot: targetSlot,
        alertChartOwners: {},
      },
      { symbol: "EURUSD", timeframe: "15m" },
    );
    assert.equal(visibleChartSlots(restored!.chartLayoutPreset).length, count);
    assert.equal(restored?.activeChartSlot, targetSlot);
  }
});
