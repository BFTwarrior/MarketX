import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { SERIES_NODE } from "./drawingObjectTree";
import type { RowProps } from "./DrawingObjectRows";
import { SeriesEye, SeriesGlyph } from "./ObjectTreeControls";

export function SeriesRow({ props, shift, selectSeries, seriesSelected }: {
  props: RowProps;
  shift: boolean;
  selectSeries: () => void;
  seriesSelected: boolean;
}) {
  const { t } = useI18n();
  const { dragClassName, ...seriesEvents } = props.rowProps(SERIES_NODE);
  return (
    <div {...seriesEvents} aria-disabled={shift} onClick={event => { if (!event.shiftKey) selectSeries(); }}
      role="button" tabIndex={0} aria-pressed={seriesSelected}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          selectSeries();
        }
      }}
      className={cn(
      "group flex h-[38px] items-center gap-[7px] pl-[23px] pr-2 text-[14px] font-medium hover:bg-terminal-hover has-[:focus-visible]:bg-terminal-hover",
      "touch-none select-none cursor-pointer outline-none focus-visible:shadow-[inset_0_0_0_2px_#2962ff] text-ink",
      seriesSelected && "bg-[#bbd9fc] hover:bg-[#bbd9fc] dark:bg-brand/30",
      dragClassName,
    )}>
      <span className={shift ? "opacity-30" : ""}><SeriesGlyph /></span>
      <span className={cn("min-w-0 flex-1 truncate", (shift || !props.candlesVisible) && "text-[#b8b8b8] dark:text-ink-faint")}>
        {props.chartLabel}
      </span>
      <SeriesEye
        disabled={shift}
        visible={props.candlesVisible}
        label={`${props.candlesVisible ? t("chartParity.hide") : t("chartParity.show")} ${props.chartTitle}`}
        tooltip={props.candlesVisible ? t("objectTree.hide") : t("objectTree.show")}
        onToggle={props.onToggleCandles}
      />
    </div>
  );
}

export function useTreeShift() {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const change = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Shift") setPressed(e.type === "keydown");
    };
    const reset = () => setPressed(false);
    window.addEventListener("keydown", change);
    window.addEventListener("keyup", change);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", change);
      window.removeEventListener("keyup", change);
      window.removeEventListener("blur", reset);
    };
  }, []);
  return pressed;
}
