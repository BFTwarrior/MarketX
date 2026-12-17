"use client";

import { useCallback, useMemo, useState } from "react";
import { ToolbarButton } from "./ToolbarButton";
import { useTimeframeFavorites } from "@/hooks/useTimeframeFavorites";
import { useI18n } from "@/hooks/useI18n";
import type { Timeframe } from "@/types";
import {
  initiallyCollapsedTimeframeGroups,
  timeframeMenuGroups,
  timeframeShortLabel,
  visibleToolbarTimeframes,
} from "./timeframeSelectorModel";
import { TimeframeMenuGroups } from "./TimeframeMenuGroups";
import { CustomIntervalDialog } from "./CustomIntervalDialog";

export function TimeframeSelector({
  timeframe,
  onChange,
}: {
  timeframe: Timeframe;
  onChange: (timeframe: Timeframe) => void;
}) {
  const { favorites, toggleFavorite, addFavorite } = useTimeframeFavorites();
  const { language } = useI18n();
  const [customOpen, setCustomOpen] = useState(false);
  // Keep the user's collapsed groups while the menu is mounted.
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(
    () => new Set(initiallyCollapsedTimeframeGroups()),
  );
  const toggleGroup = useCallback((label: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }, []);
  const visible = useMemo(() => visibleToolbarTimeframes(favorites, timeframe), [favorites, timeframe]);
  const groups = useMemo(() => timeframeMenuGroups(favorites), [favorites]);

  return (
    <div data-toolbar-control="timeframes" className="flex h-[38px] items-center">
      {visible.map((tf) => (
        <ToolbarButton
          key={tf}
          size="chip"
          active={tf === timeframe}
          aria-pressed={tf === timeframe}
          onClick={() => onChange(tf)}
          className="text-sm font-normal"
        >
          <span className={language.startsWith("zh") ? "translate-y-px" : undefined}>
            {timeframeShortLabel(tf, language)}
          </span>
        </ToolbarButton>
      ))}
      <TimeframeMenuGroups
        groups={groups}
        collapsedGroups={collapsedGroups}
        toggleGroup={toggleGroup}
        timeframe={timeframe}
        favorites={favorites}
        onChange={onChange}
        onToggleFavorite={toggleFavorite}
        onAddCustom={() => setCustomOpen(true)}
        language={language}
      />
      {customOpen && (
        <CustomIntervalDialog
          onClose={() => setCustomOpen(false)}
          onAdd={(nextTimeframe) => {
            addFavorite(nextTimeframe);
            onChange(nextTimeframe);
            setCustomOpen(false);
          }}
        />
      )}
    </div>
  );
}
