import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";

import { JSDOM } from "jsdom";
import { createStore } from "jotai";

/**
 * Behaviour-level lock for the legacy "dark by default" theme migration.
 *
 * `tests/architecture/themeConsistency.test.ts` only greps `uiStore.ts` for the
 * text `function adoptLightDefaultIfLegacy`, so inverting that function's logic
 * (for example making it return `dark` when no marker exists) keeps all five of
 * its assertions green. These tests drive `hydrateAtom` end to end instead:
 * local storage in, atom + DOM classes + persisted snapshot out.
 *
 * The contract under test (ST-17):
 *  - no `ui.themeUserSet` marker + persisted `ui.theme === "dark"` -> the stale
 *    default is repaired to `light` and written back, so the next reload is
 *    already light;
 *  - marker present + persisted `dark` -> the real user choice is preserved;
 *  - marker present + persisted `light` -> nothing is flipped backwards.
 */

const UI_STORAGE_KEY = "ui";
const THEME_USER_SET_KEY = "ui.themeUserSet";
const LEGACY_THEME_DEFAULT_KEY = "ui.themeDefault";
const THEME_USER_SET_VERSION = "v1";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const win = dom.window;

Object.defineProperty(globalThis, "window", {
  value: win,
  configurable: true,
  writable: true,
});
Object.defineProperty(globalThis, "document", {
  value: win.document,
  configurable: true,
  writable: true,
});

type UIStoreModule = typeof import("../../src/store/uiStore.js");
let uiStorePromise: Promise<UIStoreModule> | null = null;

/** Load the real store once the DOM globals above exist. */
function loadUIStore(): Promise<UIStoreModule> {
  uiStorePromise ??= import("../../src/store/uiStore.js");
  return uiStorePromise;
}

function seedPersistedUI(value: Record<string, unknown>): void {
  win.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(value));
}

function seedUserSetMarker(): void {
  win.localStorage.setItem(
    THEME_USER_SET_KEY,
    JSON.stringify(THEME_USER_SET_VERSION),
  );
}

function readPersistedUI(): Record<string, unknown> | null {
  const raw = win.localStorage.getItem(UI_STORAGE_KEY);
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

function resetEnvironment(): void {
  win.localStorage.clear();
  const root = win.document.documentElement;
  root.classList.remove("theme-light", "theme-dark");
  delete root.dataset.theme;
}

function assertDocumentTheme(theme: "light" | "dark"): void {
  const root = win.document.documentElement;
  assert.equal(
    root.classList.contains(`theme-${theme}`),
    true,
    `documentElement must carry theme-${theme}: ${root.className}`,
  );
  assert.equal(
    root.classList.contains(theme === "light" ? "theme-dark" : "theme-light"),
    false,
    "documentElement must not carry the opposite theme class",
  );
  assert.equal(
    root.dataset.theme,
    theme,
    "documentElement dataset.theme must track the resolved theme",
  );
}

beforeEach(() => {
  resetEnvironment();
});

test("legacy dark default without a user marker is repaired to light and persisted", async () => {
  const ui = await loadUIStore();
  seedPersistedUI({ theme: "dark" });
  // Superseded marker from the first migration iteration: hydrate must remove it.
  win.localStorage.setItem(
    LEGACY_THEME_DEFAULT_KEY,
    JSON.stringify(THEME_USER_SET_VERSION),
  );

  assert.equal(readPersistedUI()?.theme, "dark", "precondition: legacy dark");

  const store = createStore();
  store.set(ui.hydrateAtom);

  assert.equal(
    store.get(ui.themeAtom),
    "light",
    "a legacy dark value with no user marker must hydrate as light",
  );
  assertDocumentTheme("light");
  assert.equal(
    readPersistedUI()?.theme,
    "light",
    "the repaired theme must be written back so the next reload starts light",
  );
  assert.equal(
    win.localStorage.getItem(LEGACY_THEME_DEFAULT_KEY),
    null,
    "the superseded ui.themeDefault marker must be cleaned up",
  );
  assert.equal(
    win.localStorage.getItem(THEME_USER_SET_KEY),
    null,
    "repairing a legacy default must not claim the user set the theme",
  );
});

test("a user-set dark theme survives hydration after the default turned light", async () => {
  const ui = await loadUIStore();
  seedPersistedUI({ theme: "dark" });
  seedUserSetMarker();

  const store = createStore();
  store.set(ui.hydrateAtom);

  assert.equal(
    store.get(ui.themeAtom),
    "dark",
    "an explicit user choice must never be rewritten by the legacy migration",
  );
  assertDocumentTheme("dark");
  assert.equal(
    readPersistedUI()?.theme,
    "dark",
    "the persisted user choice must stay dark after hydration",
  );
});

test("a user-set light theme is not flipped by hydration", async () => {
  const ui = await loadUIStore();
  seedPersistedUI({ theme: "light" });
  seedUserSetMarker();

  const store = createStore();
  store.set(ui.hydrateAtom);

  assert.equal(store.get(ui.themeAtom), "light");
  assertDocumentTheme("light");
  assert.equal(readPersistedUI()?.theme, "light");
});

test("an already-light snapshot without a marker stays light", async () => {
  const ui = await loadUIStore();
  seedPersistedUI({ theme: "light" });

  const store = createStore();
  store.set(ui.hydrateAtom);

  assert.equal(
    store.get(ui.themeAtom),
    "light",
    "light snapshots need no repair and must not be forced through the migration",
  );
  assertDocumentTheme("light");
  assert.equal(readPersistedUI()?.theme, "light");
});
