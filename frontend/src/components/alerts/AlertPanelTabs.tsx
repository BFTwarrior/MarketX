import { cn } from "@/utils/cn";
import type { AlertPanelContentProps } from "./AlertPanelContent";

export function AlertPanelTabs({
  copy,
  tab,
  setTab,
  alertCount,
}: Pick<AlertPanelContentProps, "copy" | "tab" | "setTab" | "alertCount">) {
  return (
    <div className="shrink-0 px-4 pt-3 pb-0.5">
      <div className="flex h-[34px] w-full items-center gap-[3px] rounded-lg bg-[#f2f2f2] dark:bg-terminal-panel-2 p-[3px]">
        <button
          type="button"
          data-testid="alert-tab-alerts"
          aria-pressed={tab === "alerts"}
          onClick={() => setTab("alerts")}
          className={cn(
            "flex h-[28px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm leading-[18px] font-medium transition-colors",
            tab === "alerts"
              ? "bg-terminal-panel text-ink shadow-sm"
              : "text-[#464646] hover:text-ink dark:text-ink-muted",
          )}
        >
          {copy("alerts")}
          {alertCount > 0 && (
            <span className="rounded-full bg-terminal-panel-3 px-1.5 text-xs text-ink-muted">
              {alertCount}
            </span>
          )}
        </button>
        <button
          type="button"
          data-testid="alert-tab-log"
          aria-pressed={tab === "log"}
          onClick={() => setTab("log")}
          className={cn(
            "flex h-[28px] min-w-0 flex-1 items-center justify-center rounded-[5px] text-sm leading-[18px] font-medium transition-colors",
            tab === "log"
              ? "bg-terminal-panel text-ink shadow-sm"
              : "text-[#464646] hover:text-ink dark:text-ink-muted",
          )}
        >
          {copy("log")}
        </button>
      </div>
    </div>
  );
}
