import type { BackendLayout } from "@/services/api/resources/layoutsApi";

export const layoutSortModes = ["nameAsc", "nameDesc", "modifiedAsc", "modifiedDesc"] as const;
export type LayoutSortMode = (typeof layoutSortModes)[number];
export type LayoutListEntry = Pick<BackendLayout, "id" | "name" | "updatedAt">;

export function formatSavedLayoutMetadata(row: Pick<BackendLayout, "symbol" | "timeframe">): string {
  const ticker = row.symbol?.split(":").at(-1);
  // Preserve legacy interval codes so old snapshots can differ from newly saved canonical values.
  const timeframe = row.timeframe?.replace(/^(\d+)m$/, "$1");
  return [ticker, timeframe].filter(Boolean).join(", ");
}

export function selectLayoutRows<T extends LayoutListEntry>(
  rows: readonly T[], query: string, sort: LayoutSortMode, locale?: string,
): T[] {
  const search = query.trim().toLocaleLowerCase(locale);
  const visible = rows.filter((row) => row.name.toLocaleLowerCase(locale).includes(search));
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const reverse = sort === "nameDesc" || sort === "modifiedDesc" ? -1 : 1;
  return visible.sort((a, b) => {
    const order = sort === "nameAsc" || sort === "nameDesc"
      ? collator.compare(a.name, b.name)
      : (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0);
    return order * reverse;
  });
}
