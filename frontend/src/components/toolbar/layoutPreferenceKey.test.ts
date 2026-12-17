import { createStore } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { afterEach, expect, test, vi } from "vitest";
import { SAVED_LAYOUT_FAVORITES_STORAGE_KEY } from "./savedLayoutFavorites";
import { layoutPreferenceKey } from "./layoutPreferenceKey";

const namespace = SAVED_LAYOUT_FAVORITES_STORAGE_KEY.split(".")[0];
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

test.each([
  ["saved-layout-autosave", "false"],
  ["saved-layout-list-sort", JSON.stringify("modifiedDesc")],
  ["layout-name-emoji-recents", JSON.stringify([{ kind: "emoji", value: "☀️" }])],
] as const)("copies %s once, without overwriting either generation", (name, value) => {
  const original = namespace + "." + name;
  localStorage.setItem(original, value);
  const current = layoutPreferenceKey(name);
  expect(current).toBe("marketx." + name);
  expect(localStorage.getItem(current)).toBe(value);
  localStorage.setItem(current, "null");
  expect(localStorage.getItem(layoutPreferenceKey(name))).toBe("null");
  expect(localStorage.getItem(original)).toBe(value);
});

test("quota errors preserve the earlier value and keep the toolbar loadable", () => {
  const key = namespace + ".saved-layout-autosave";
  localStorage.setItem(key, "true");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  const store = createStore();
  const autosave = atomWithStorage(layoutPreferenceKey("saved-layout-autosave"), false);
  const unsubscribe = store.sub(autosave, () => {});
  try {
    expect(store.get(autosave)).toBe(true);
  } finally {
    unsubscribe();
  }
  expect(localStorage.getItem(key)).toBe("true");
});
