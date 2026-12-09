import { atomWithStorage } from "jotai/utils";

// Keep this key stable so existing saved-layout favorites survive the state-module extraction.
export const SAVED_LAYOUT_FAVORITES_STORAGE_KEY = "marketlens.saved-layout-favorites";
export const savedLayoutFavoritesAtom = atomWithStorage<string[]>(SAVED_LAYOUT_FAVORITES_STORAGE_KEY, []);

export function toggleSavedLayoutFavorite(favorites: readonly string[], id: string): string[] {
  return favorites.includes(id)
    ? favorites.filter((favoriteId) => favoriteId !== id)
    : [...favorites, id];
}

export function selectFavoriteLayouts<T extends { id: string }>(
  rows: readonly T[],
  favorites: readonly string[],
): T[] {
  const rowsById = new Map(rows.map((row) => [row.id, row] as const));
  return favorites.flatMap((id) => {
    const row = rowsById.get(id);
    return row ? [row] : [];
  });
}

export function savedLayoutShortcutInitial(name: string): string {
  return Array.from(name.trim())[0] ?? "";
}
