import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore } from "jotai";
import test from "node:test";
import {
  SAVED_LAYOUT_FAVORITES_STORAGE_KEY,
  savedLayoutFavoritesAtom,
  savedLayoutShortcutInitial,
  selectFavoriteLayouts,
  toggleSavedLayoutFavorite,
} from "../../src/components/toolbar/savedLayoutFavorites";

const toolbarSource = readFileSync("src/components/toolbar/SavedLayoutToolbarMenu.tsx", "utf8");

function withLocalStorage(run: (values: Map<string, string>) => void) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: storage },
  });
  try { run(values); }
  finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

test("saved-layout favorites persist and restore from the existing local-storage key", () => withLocalStorage((values) => {
  const firstStore = createStore();
  const unmountFirst = firstStore.sub(savedLayoutFavoritesAtom, () => {});
  firstStore.set(savedLayoutFavoritesAtom, (ids) => toggleSavedLayoutFavorite(ids, "layout-a"));
  assert.deepEqual(JSON.parse(values.get(SAVED_LAYOUT_FAVORITES_STORAGE_KEY) ?? "null"), ["layout-a"]);
  unmountFirst();

  const freshStore = createStore();
  const unmountFresh = freshStore.sub(savedLayoutFavoritesAtom, () => {});
  assert.deepEqual(freshStore.get(savedLayoutFavoritesAtom), ["layout-a"]);
  unmountFresh();
}));

test("favorite quick links follow favorite order, ignore stale IDs, and disappear when unfavorited", () => {
  const rows = [{ id: "layout-a" }, { id: "layout-b" }, { id: "layout-c" }];
  assert.deepEqual(
    selectFavoriteLayouts(rows, ["layout-c", "deleted-layout", "layout-a"]).map((row) => row.id),
    ["layout-c", "layout-a"],
  );
  const remaining = toggleSavedLayoutFavorite(["layout-c", "layout-a"], "layout-c");
  assert.deepEqual(selectFavoriteLayouts(rows, remaining).map((row) => row.id), ["layout-a"]);
  assert.equal(savedLayoutShortcutInitial("  未命名"), "未");
});

test("saved layout favorites render toolbar quick-open controls", () => {
  assert.match(toolbarSource, /selectFavoriteLayouts\(rows,\s*favorites\)/);
  assert.match(toolbarSource, /data-saved-layout-favorite-link/);
  assert.match(toolbarSource, /savedLayoutShortcutInitial\(row\.name\)/);
  assert.match(toolbarSource, /onClick=\{\(\)\s*=>\s*open\(row\)\}/);
  assert.match(toolbarSource, /<FavoriteLayoutQuickLinks rows=\{rows\} favorites=\{favorites\} activeId=\{active\?\.id\} open=\{open\} \/>/);
});

test("favorite quick links follow the layout menu and match the measured shortcut geometry", () => {
  const menuButtonEnd = toolbarSource.indexOf("</Dropdown>");
  const favoriteMount = toolbarSource.indexOf("<FavoriteLayoutQuickLinks");
  const quickLinkSource = toolbarSource.split("function FavoriteLayoutQuickLinks")[1]?.split("function LayoutRenameDialog")[0] ?? "";

  assert.ok(menuButtonEnd >= 0 && favoriteMount > menuButtonEnd);
  assert.match(toolbarSource, /<FavoriteLayoutQuickLinks rows=\{rows\} favorites=\{favorites\} activeId=\{active\?\.id\} open=\{open\} \/>/);
  assert.match(quickLinkSource, /h-\[38px\] w-7/);
  assert.match(quickLinkSource, /h-\[22px\] w-\[22px\]/);
  assert.match(quickLinkSource, /border-\[#222\]/);
  assert.match(quickLinkSource, /bg-\[#222\]/);
});
