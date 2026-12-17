import { Dropdown } from "@/components/ui/Dropdown";
import { cn } from "@/utils/cn";
import type { PanelCopy } from "./AlertPanelMenuItems";
import type { AlertPanelCopyKey } from "./alertPanelCopy";
import { ALERT_PANEL_SORT_FIELDS, type AlertPanelSort } from "./alertPanelModel";

const SORT_LABELS: Record<(typeof ALERT_PANEL_SORT_FIELDS)[number], AlertPanelCopyKey> = {
  symbol: "sortSymbol",
  name: "sortName",
  info: "sortInfo",
  createdAt: "sortCreatedAt",
  triggerTime: "sortTriggerTime",
};

export { AlertMoreMenu } from "./AlertMoreMenu";
export { LogMoreMenu } from "./LogMoreMenu";
export type { AlertKindFilter } from "./AlertPanelMenuItems";

export function SortMenu({
  copy,
  sort,
  onChange,
}: {
  copy: PanelCopy;
  sort: AlertPanelSort;
  onChange: (value: AlertPanelSort) => void;
}) {
  return (
    <Dropdown
      align="right"
      width={248}
      panelStyle={{ zIndex: 1000 }}
      panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-1 shadow-popover"
      trigger={(isOpen) => (
        <button
          type="button"
          aria-label={copy("sort")}
          aria-expanded={isOpen}
          title={copy("sort")}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19.5 18.5h-3M21.5 13.5h-5M23.5 8.5h-7M8.5 7v13.5M4.5 16.5l4 4 4-4"
            />
          </svg>
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={copy("sort")} className="max-h-[min(70vh,500px)] overflow-y-auto">
          {ALERT_PANEL_SORT_FIELDS.map((field) => (
            <div key={field} className="px-2 pt-1">
              <div className="px-1 py-1 text-xs font-medium text-ink-muted">{copy(SORT_LABELS[field])}</div>
              {(["asc", "desc"] as const).map((direction) => {
                const selected = sort.field === field && sort.direction === direction;
                const directionLabel = copy(direction === "asc" ? "ascending" : "descending");
                return (
                  <button
                    key={direction}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      onChange({ field, direction });
                      close();
                    }}
                    className="flex h-[32px] w-full items-center gap-2 rounded px-2 text-left text-[14px] text-ink hover:bg-terminal-hover"
                  >
                    <span
                      aria-hidden
                      className={cn("h-2 w-2 rounded-full", selected ? "bg-[#2962ff]" : "bg-transparent")}
                    />
                    <span>{directionLabel}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
