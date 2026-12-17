import { SAVED_LAYOUT_FAVORITES_STORAGE_KEY } from "./savedLayoutFavorites";

type LayoutPreference = "saved-layout-autosave" | "saved-layout-list-sort" | "layout-name-emoji-recents";

// The archived layout preferences shared the favorites namespace. Copy only
// missing values and leave both existing preferences and the original intact.
export function layoutPreferenceKey(name: LayoutPreference): string {
  const current = "marketx." + name;
  if (typeof window === "undefined") return current;
  try {
    const store = window.localStorage;
    if (store.getItem(current) !== null) return current;
    const namespace = SAVED_LAYOUT_FAVORITES_STORAGE_KEY.split(".")[0];
    const previousKey = namespace + "." + name;
    const previous = store.getItem(previousKey);
    if (previous !== null) {
      try {
        store.setItem(current, previous);
      } catch {
        return previousKey;
      }
    }
  } catch {
    // Private browsing and quota limits must not prevent loading the toolbar.
  }
  return current;
}
