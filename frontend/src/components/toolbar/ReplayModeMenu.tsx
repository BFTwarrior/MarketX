"use client";

import { ChevronDown } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import { chartLayoutPresetAtom, replayLayoutModeAtom, setReplayLayoutModeAtom } from "@/store/replayLayoutStore";
import { cn } from "@/utils/cn";
import { ToolbarButton } from "./ToolbarButton";

/** Scope selection shares the existing replay state; it does not toggle replay. */
export function ReplayModeMenu() {
  const { language, t } = useI18n();
  const layout = useAtomValue(chartLayoutPresetAtom);
  const mode = useAtomValue(replayLayoutModeAtom);
  const setMode = useSetAtom(setReplayLayoutModeAtom);
  // Han and Japanese labels are short; Latin-script languages need the wider
  // panel so "Single chart" never truncates.
  const cjk = language === "zh" || language === "zh-TW" || language === "ja";

  if (layout === "single") return null;

  return (
    <Dropdown align="left" width={cjk ? 96 : 112}
      trigger={open => (
        <ToolbarButton size="plain" active={open} data-toolbar-control="replay-mode" aria-haspopup="menu" aria-expanded={open}
          aria-label={t("replayMenu.type")} title={t("replayMenu.type")}
          className="w-5">
          <ChevronDown size={12} aria-hidden="true" className={cn("tv-chevron-spring", open && "rotate-180")} />
        </ToolbarButton>
      )}>
      {close => (
        <div role="menu" aria-label={t("replayMenu.type")} data-replay-mode-menu>
          {([
            { value: "single_chart", label: t("replayMenu.singleChart") },
            { value: "all_charts", label: t("replayMenu.allCharts") },
          ] as const).map(option => (
            <MenuItem key={option.value} role="menuitemradio" aria-checked={mode === option.value}
              className={cn("h-8 min-h-8 whitespace-nowrap rounded px-2 text-[14px] font-normal text-ink", mode === option.value && "bg-terminal-hover")}
              onClick={() => { setMode(option.value); close(); }}>
              {option.label}
            </MenuItem>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
