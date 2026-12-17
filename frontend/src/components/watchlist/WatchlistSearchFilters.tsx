import type { AppLanguage } from "@/i18n/localization";
import {
  CATEGORY_KEYS,
  type CategoryCounts,
  type CategoryKey,
} from "./watchlistSearchModel";
import { categoryLabel } from "./watchlistSearchCopy";

interface WatchlistSearchFiltersProps {
  language: AppLanguage;
  category: CategoryKey;
  counts: CategoryCounts;
  onSelect: (category: CategoryKey) => void;
}

export function WatchlistSearchFilters({
  language,
  category,
  counts,
  onSelect,
}: WatchlistSearchFiltersProps) {
  return (
    <div className="flex h-8 shrink-0 flex-wrap items-center gap-1 px-5">
      {CATEGORY_KEYS.filter((key) => key === "all" || counts[key] > 0).map(
        (key) => (
          <button
            key={key}
            type="button"
            aria-pressed={category === key}
            onClick={() => onSelect(key)}
            className={`h-7 shrink-0 rounded-[14px] px-[11px] text-[14px] leading-none transition-colors ${
              category === key
                ? "bg-[#222222] text-white"
                : "bg-[#f2f2f2] text-black hover:bg-[#e8e8e8]"
            }`}
          >
            {categoryLabel(key, language)}
          </button>
        ),
      )}
    </div>
  );
}
