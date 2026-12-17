import { cn } from "@/utils/cn";
import {
  GROUP_TABS,
  MAIN_TABS,
  groupTabLabel,
  mainTabLabel,
  type AdvancedWatchlistCopy,
  type GroupTab,
} from "./advancedWatchlistModel";

interface TabsProps {
  copy: AdvancedWatchlistCopy;
}

export function AdvancedMainTabs({ copy }: TabsProps) {
  return (
    <div className="mt-6 flex gap-6 border-b border-terminal-border px-[100px]">
      {MAIN_TABS.map((tab) => {
        const selected = tab === "overview";
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={selected}
            disabled={!selected}
            className={cn(
              "-mb-px h-8 border-b-2 text-[16px] font-semibold",
              selected
                ? "border-ink text-ink"
                : "cursor-default border-transparent text-ink-faint hover:text-ink-faint disabled:border-transparent disabled:text-ink-faint disabled:hover:text-ink-faint",
            )}
          >
            {mainTabLabel(tab, copy)}
          </button>
        );
      })}
    </div>
  );
}

interface GroupTabsProps extends TabsProps {
  groupTab: GroupTab;
  onSelect: (tab: GroupTab) => void;
}

export function AdvancedGroupTabs({
  copy,
  groupTab,
  onSelect,
}: GroupTabsProps) {
  return (
    <>
      {GROUP_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={groupTab === tab}
          onClick={() => onSelect(tab)}
          className={cn(
            "h-8 rounded px-3 text-[14px]",
            groupTab === tab
              ? "bg-terminal-hover font-semibold text-ink"
              : "text-ink-muted hover:bg-terminal-hover",
          )}
        >
          {groupTabLabel(tab, copy)}
        </button>
      ))}
    </>
  );
}
