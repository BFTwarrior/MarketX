import assert from "node:assert/strict";
import test from "node:test";
import { createStore } from "jotai";

type ChartAtomsModule = typeof import("../../src/store/chart/chartAtoms");

/**
 * Storage key that carries the user's selected timeframe across reloads.
 *
 * Mirrors `CURRENT_TIMEFRAME_KEY`; the literal is used so the test also guards
 * the on-disk key name against accidental renames that would orphan a user's
 * saved timeframe.
 */
const TIMEFRAME_STORAGE_KEY = "marketlens.chart.timeframe.v1";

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

/**
 * Runs `run` with a stubbed `window.localStorage`, and hands it a loader that
 * re-evaluates `chartAtoms` so the "fresh page load" initial value is observed
 * instead of any value cached by a previous test.
 */
function withMockedLocalStorage<T>(
  storage: Storage,
  run: (loadFreshAtoms: () => ChartAtomsModule) => T,
): T {
  const previousDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const atomsModulePath = require.resolve("../../src/store/chart/chartAtoms");
  const loadFreshAtoms = (): ChartAtomsModule => {
    delete require.cache[atomsModulePath];
    return require(atomsModulePath) as ChartAtomsModule;
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { localStorage: storage },
  });
  try {
    return run(loadFreshAtoms);
  } finally {
    delete require.cache[atomsModulePath];
    if (previousDescriptor) {
      Object.defineProperty(globalThis, "window", previousDescriptor);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
}

function initialTimeframeFor(storage: Storage): unknown {
  return withMockedLocalStorage(storage, (loadFreshAtoms) => {
    const { timeframeAtom } = loadFreshAtoms();
    return createStore().get(timeframeAtom);
  });
}

test("a persisted daily timeframe survives a reload instead of falling back to 15m", () => {
  const storage = createMemoryStorage({
    [TIMEFRAME_STORAGE_KEY]: JSON.stringify("1D"),
  });

  assert.equal(initialTimeframeFor(storage), "1D");
});

test("a persisted timeframe stored as a raw string also survives a reload", () => {
  const storage = createMemoryStorage({ [TIMEFRAME_STORAGE_KEY]: "1D" });

  assert.equal(initialTimeframeFor(storage), "1D");
});

test("a persisted long-range timeframe survives a reload", () => {
  const storage = createMemoryStorage({
    [TIMEFRAME_STORAGE_KEY]: JSON.stringify("3M"),
  });

  assert.equal(initialTimeframeFor(storage), "3M");
});

test("a missing persisted timeframe falls back to 15m", () => {
  assert.equal(initialTimeframeFor(createMemoryStorage()), "15m");
});

test("an unparseable persisted timeframe falls back to 15m without throwing", () => {
  const storage = createMemoryStorage({
    [TIMEFRAME_STORAGE_KEY]: "{not json at all",
  });

  assert.equal(initialTimeframeFor(storage), "15m");
});

test("a retired timeframe that is no longer offered falls back to 15m", () => {
  const storage = createMemoryStorage({
    [TIMEFRAME_STORAGE_KEY]: JSON.stringify("7x"),
  });

  assert.equal(initialTimeframeFor(storage), "15m");
});

test("a non-string persisted value falls back to 15m", () => {
  const storage = createMemoryStorage({
    [TIMEFRAME_STORAGE_KEY]: JSON.stringify({ timeframe: "1D" }),
  });

  assert.equal(initialTimeframeFor(storage), "15m");
});

test("the default timeframe constant still matches the documented fallback", () => {
  const storage = createMemoryStorage();
  const timeframe = initialTimeframeFor(storage);

  assert.equal(
    timeframe,
    "15m",
    "DEFAULT_TF must remain the documented fallback so a corrupt value never leaves the chart blank",
  );
});

/**
 * Builds a `window` stub rich enough to load the store domain modules, which
 * register listeners at import time.
 */
function createWindowStub(storage: Storage): Record<string, unknown> {
  return {
    localStorage: storage,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  };
}

function withMockedWindow<T>(
  storage: Storage,
  modulePaths: string[],
  run: (loadFresh: (path: string) => unknown) => T,
): T {
  const previousDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const resolved = modulePaths.map((path) => require.resolve(path));
  const loadFresh = (path: string): unknown => {
    delete require.cache[require.resolve(path)];
    return require(path);
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: createWindowStub(storage),
  });
  try {
    return run(loadFresh);
  } finally {
    for (const path of resolved) delete require.cache[path];
    if (previousDescriptor) {
      Object.defineProperty(globalThis, "window", previousDescriptor);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
}

test("selecting a timeframe persists it so the next load restores that choice", () => {
  const storage = createMemoryStorage();

  withMockedWindow(
    storage,
    [
      "../../src/store/chart/chartAtoms",
      "../../src/store/chart/symbolDomain",
    ],
    () => {
      const { timeframeAtom } = require("../../src/store/chart/chartAtoms") as typeof import("../../src/store/chart/chartAtoms");
      const { setTimeframeAtom: applyTimeframe } = require("../../src/store/chart/symbolDomain") as typeof import("../../src/store/chart/symbolDomain");
      const store = createStore();

      store.set(applyTimeframe, "1D");

      assert.equal(store.get(timeframeAtom), "1D");
      assert.equal(
        storage.getItem(TIMEFRAME_STORAGE_KEY),
        JSON.stringify("1D"),
        "the selected timeframe must be written to the shared storage key",
      );
    },
  );
});

test("re-selecting the timeframe the chart already shows does not write storage", () => {
  const storage = createMemoryStorage();

  withMockedWindow(
    storage,
    [
      "../../src/store/chart/chartAtoms",
      "../../src/store/chart/symbolDomain",
    ],
    () => {
      const { setTimeframeAtom: applyTimeframe } = require("../../src/store/chart/symbolDomain") as typeof import("../../src/store/chart/symbolDomain");
      const store = createStore();

      store.set(applyTimeframe, "15m");

      assert.equal(
        storage.getItem(TIMEFRAME_STORAGE_KEY),
        null,
        "the early-return path for an unchanged timeframe must not touch storage",
      );
    },
  );
});

