import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createStore } from "jotai";
import type { BackendLayout } from "../../src/services/api/resources/layoutsApi";
import { activeLayoutIdAtom } from "../../src/store/layoutStore";
import { backendSessionAtom, workspaceReadyAtom } from "../../src/store/authStore";
import { setTimeframeAtom, timeframeAtom } from "../../src/store/chartStore";
import {
  activeLocalLayoutAtom,
  LOCAL_LAYOUTS_STORAGE_KEY,
  localLayoutDirtyAtom,
  localLayoutsAtom,
  openLocalLayoutAtom,
  renameLocalLayoutAtom,
  restoreLocalLayoutAtom,
  saveLocalLayoutAtom,
} from "../../src/store/localLayoutStore";

const activeKey = LOCAL_LAYOUTS_STORAGE_KEY.split(".")[0] + ".active-local-saved-layout.v1";
const savedLayoutActionSource = readFileSync("src/components/toolbar/useSavedLayoutActions.ts", "utf8");
const savedLayoutMenuSource = readFileSync("src/components/toolbar/SavedLayoutToolbarMenu.tsx", "utf8");

function savedLayout(id: string, timeframe: string): BackendLayout {
  return {
    id, name: id, symbol: "BINANCE:BTCUSDT", timeframe, isDefault: false,
    createdAt: "2026-11-27T00:00:00.000Z", updatedAt: "2026-11-27T00:00:00.000Z",
    state: {
      version: 1, drawingContextId: id, chartLayoutPreset: "single", replayLayoutMode: "single_chart",
      drawings: [], indicators: [],
      panels: { sizes: { left: 320, right: 300, bottom: 260 }, rightOpen: false, bottomOpen: false, bottomTab: "journal" },
    },
  };
}

function withBrowser(run: (values: Map<string, string>) => void) {
  const values = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const mockWindow = Object.assign(new EventTarget(), { localStorage: storage });
  Object.defineProperty(globalThis, "window", { configurable: true, value: mockWindow });
  try { run(values); }
  finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

test("opening and switching local layouts persist the active ID without rewriting saved snapshots", () => withBrowser((values) => {
  const day = savedLayout("local-day", "1D");
  const intraday = savedLayout("local-15m", "15m");
  const serialized = JSON.stringify([day, intraday]);
  values.set(LOCAL_LAYOUTS_STORAGE_KEY, serialized);
  const store = createStore();
  store.set(openLocalLayoutAtom, day);
  assert.equal(values.get(activeKey), day.id);
  store.set(openLocalLayoutAtom, intraday);
  assert.equal(values.get(activeKey), intraday.id);
  assert.equal(values.get(LOCAL_LAYOUTS_STORAGE_KEY), serialized);
  assert.equal(store.get(activeLayoutIdAtom), null);
}));

test("a ready local workspace restores the most recently opened snapshot in a fresh store", () => withBrowser((values) => {
  const day = savedLayout("local-day", "1D");
  const intraday = savedLayout("local-15m", "15m");
  values.set(LOCAL_LAYOUTS_STORAGE_KEY, JSON.stringify([day, intraday]));
  const original = createStore();
  original.set(openLocalLayoutAtom, day);
  original.set(openLocalLayoutAtom, intraday);

  const fresh = createStore();
  fresh.set(restoreLocalLayoutAtom);
  assert.equal(fresh.get(activeLocalLayoutAtom), undefined);
  fresh.set(workspaceReadyAtom, true);
  fresh.set(restoreLocalLayoutAtom);
  assert.equal(fresh.get(activeLocalLayoutAtom)?.name, intraday.name);
  assert.equal(fresh.get(timeframeAtom), "15m");
}));

test("saving a local layout makes it the selection on the next startup", () => withBrowser((values) => {
  const original = createStore();
  original.set(saveLocalLayoutAtom, { name: "Saved layout" });
  const saved = original.get(activeLocalLayoutAtom);
  assert.ok(saved);
  assert.equal(values.get(activeKey), saved.id);

  const fresh = createStore();
  fresh.set(workspaceReadyAtom, true);
  fresh.set(restoreLocalLayoutAtom);
  assert.equal(fresh.get(activeLocalLayoutAtom)?.id, saved.id);
}));

test("recent metadata remains a saved snapshot until a manual save refreshes it", () => withBrowser((values) => {
  const daily = savedLayout("local-daily", "1D");
  values.set(LOCAL_LAYOUTS_STORAGE_KEY, JSON.stringify([daily]));
  const store = createStore();
  const unsubscribe = store.sub(localLayoutsAtom, () => {});
  try {
    store.set(openLocalLayoutAtom, daily);

    store.set(setTimeframeAtom, "15m");
    assert.equal(store.get(timeframeAtom), "15m");
    assert.equal(store.get(localLayoutDirtyAtom), true);
    assert.equal(store.get(localLayoutsAtom)[0]?.timeframe, "1D");

    store.set(saveLocalLayoutAtom, { id: daily.id, name: daily.name });
    assert.equal(store.get(localLayoutsAtom)[0]?.timeframe, "15m");
    assert.equal(JSON.parse(values.get(LOCAL_LAYOUTS_STORAGE_KEY) ?? "[]")[0]?.timeframe, "15m");
    assert.equal(store.get(localLayoutDirtyAtom), false);

    store.set(setTimeframeAtom, "1D");
    assert.equal(store.get(localLayoutDirtyAtom), true);
    assert.equal(store.get(localLayoutsAtom)[0]?.timeframe, "15m");

    store.set(saveLocalLayoutAtom, { id: daily.id, name: daily.name });
    assert.equal(store.get(localLayoutsAtom)[0]?.timeframe, "1D");
    assert.equal(JSON.parse(values.get(LOCAL_LAYOUTS_STORAGE_KEY) ?? "[]")[0]?.timeframe, "1D");
  } finally {
    unsubscribe();
  }
}));

test("recent metadata renders the saved row rather than the unsaved chart timeframe", () => {
  const recentRenderer = savedLayoutMenuSource.split("function RecentLayouts")[1]?.split("function Rule")[0] ?? "";
  assert.match(recentRenderer, /formatSavedLayoutMetadata\(row\)/);
  assert.doesNotMatch(recentRenderer, /timeframeAtom/);
});

test("local autosave refreshes only a dirty active snapshot through the shared writer", () => {
  assert.match(savedLayoutMenuSource, /useSavedLayoutActions\(props\)/);
  assert.match(savedLayoutActionSource, /if \(cloud \|\| !autosave \|\| !localDirty \|\| !localActive \|\| prompting\.current \|\| renameTarget\) return;/);
  assert.match(savedLayoutActionSource, /saveLocal\(\{ id: localActive\.id, name: localActive\.name \}\)/);
  assert.match(savedLayoutActionSource, /\}, 900\);/);
});

test("a stale or corrupt local selection leaves the workspace unchanged", () => withBrowser((values) => {
  const store = createStore();
  store.set(workspaceReadyAtom, true);
  const defaultTimeframe = store.get(timeframeAtom);
  values.set(activeKey, "missing");
  for (const serialized of [JSON.stringify([savedLayout("local-day", "1D")]), "not-json"]) {
    values.set(LOCAL_LAYOUTS_STORAGE_KEY, serialized);
    store.set(restoreLocalLayoutAtom);
    assert.equal(store.get(activeLocalLayoutAtom), undefined);
    assert.equal(store.get(timeframeAtom), defaultTimeframe);
  }
}));

test("a cloud workspace does not restore the local saved layout", () => withBrowser((values) => {
  const store = createStore();
  store.set(workspaceReadyAtom, true);
  store.set(backendSessionAtom, true);
  store.set(activeLayoutIdAtom, "cloud-layout");
  values.set(LOCAL_LAYOUTS_STORAGE_KEY, JSON.stringify([savedLayout("local-day", "1D")]));
  values.set(activeKey, "local-day");
  store.set(restoreLocalLayoutAtom);
  assert.equal(store.get(activeLayoutIdAtom), "cloud-layout");
  assert.equal(store.get(activeLocalLayoutAtom), undefined);
}));

test("layout rename stores a separate emoji and preserves it across save and restart", () => withBrowser((values) => {
  const store = createStore();
  store.set(saveLocalLayoutAtom, { name: "Original" });
  const original = store.get(activeLocalLayoutAtom)!;
  const update = { id: original.id, name: "Renamed", emoji: "😀" };
  store.set(renameLocalLayoutAtom, update);
  const renamed = store.get(activeLocalLayoutAtom)!;
  assert.equal(renamed.name, "Renamed");
  assert.deepEqual(renamed.state, { ...original.state, layoutNameEmoji: "😀" });
  store.set(saveLocalLayoutAtom, { id: original.id, name: renamed.name });

  const fresh = createStore();
  fresh.set(workspaceReadyAtom, true);
  fresh.set(restoreLocalLayoutAtom);
  const restored = fresh.get(activeLocalLayoutAtom)!;
  assert.equal(restored.name, "Renamed");
  assert.equal(Reflect.get(restored.state, "layoutNameEmoji"), "😀");
  const clear = { ...update, emoji: undefined };
  fresh.set(renameLocalLayoutAtom, clear);
  assert.equal(Reflect.has(fresh.get(activeLocalLayoutAtom)!.state, "layoutNameEmoji"), false);
}));
