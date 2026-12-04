"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import type { IChartApi, UTCTimestamp } from "lightweight-charts";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Loader2,
  X,
} from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import type { Candle } from "@/types";
import {
  chartTimeZoneAtom,
  loadingAtom,
  resolvedChartTimeZoneAtom,
  setChartTimeZoneAtom,
  setCrosshairAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { cn } from "@/utils/cn";
import { focusFirstWithin, trapFocusWithin } from "@/utils/focusManagement";
import {
  CHART_TIME_ZONE_OPTIONS,
  calendarCells,
  canSelectGoToTime,
  candlesCoverGoToTime,
  chartTimeZoneToIntlTimeZone,
  firstCandleIndexAtOrAfter,
  formatDateInput,
  formatGoToMarkerLabel,
  formatUtcOffset,
  goToSelectionDraft,
  goToDateLogicalRange,
  goToDialogPosition,
  parseLocalDateTime,
  type ChartTimeZoneId,
  type ChartTimeZoneOption,
  type ElementAnchor,
  type GoToSelection,
} from "./chartTimeNavigation";
import { getChartViewportController } from "./chartViewportController";
import {
  getTimeNavigationCatalog,
  resolveTimeNavigationShortcut,
  type TimeNavigationCatalog,
  type TimeNavigationResolution,
  type TimeNavigationShortcut,
  type TimeRangeShortcut,
} from "@/services/api/resources/timeNavigationApi";
import type { LoadedGoToHistory } from "@/hooks/useMarketData";
import { ChartPopupSurface } from "./ChartPopupSurface";
import { GoToDialog, GoToJumpMarker } from "./chartTimeToolbarDialogs";
import {
  GO_TO_DIALOG_SIZE,
  TIME_ZONE_MENU_SIZE,
  WEEKDAYS_BY_LANG,
  clearChartCrosshair,
  defaultGoToDraft,
  formatClock,
  monthFromDateInput,
  monthTitle,
  elementAnchorFromRect,
  floatingMenuPosition,
  inputShell,
  timeZoneOptionText,
  type GoToMarkerState,
  type PendingGoToNavigation,
  type ShortcutTooltipState,
} from "./chartTimeToolbarModel";
import { appLanguageAtom } from "@/store/localeStore";
import { APP_LOCALES, type AppLanguage } from "@/i18n/localization";
import { timeRangeShortLabel } from "@/components/toolbar/timeframeSelectorModel";


function TimeZoneMenu({
  anchor,
  now,
  selected,
  onSelect,
  onClose,
}: {
  anchor: ElementAnchor | null;
  now: Date;
  selected: ChartTimeZoneId;
  onSelect: (timeZone: ChartTimeZoneId) => void;
  onClose: () => void;
}) {
  const position = useMemo(
    () =>
      floatingMenuPosition(
        anchor ?? {
          left: window.innerWidth - 96,
          right: window.innerWidth - 8,
          top: window.innerHeight - 32,
          bottom: window.innerHeight,
        },
        TIME_ZONE_MENU_SIZE,
      ),
    [anchor],
  );

  return createPortal(
    <div data-chart-ui className="fixed inset-0 z-85">
      <ChartPopupSurface
        dragLabel="Move time zone menu"
        resetKey={`${position.left}:${position.top}`}
        onDismiss={onClose}
        data-chart-time-zone-menu
        role="menu"
        aria-label="Chart time zone"
        className={cn(
          "fixed max-h-[min(520px,calc(100vh-48px))] w-[250px] overflow-y-auto rounded-xl border border-terminal-border-strong bg-terminal-raised p-1.5 text-[13px] font-semibold text-ink shadow-floating",
        )}
        style={{
          left: position.left,
          top: position.top,
          maxHeight: "min(520px, calc(100dvh - 48px))",
        }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {CHART_TIME_ZONE_OPTIONS.map((option, index) => {
          const active = option.id === selected;
          const afterPinned = index === 1;
          return (
            <div key={option.id}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => onSelect(option.id)}
                className={cn(
                  "flex h-9 w-full items-center justify-between rounded-lg px-3 text-left transition-colors hover:bg-terminal-hover",
                  active ? "bg-toolbar-active text-ink" : "text-ink-muted",
                )}
              >
                <span className="truncate">{timeZoneOptionText(option, now)}</span>
              </button>
              {afterPinned && <div className="my-1 h-px bg-terminal-border" />}
            </div>
          );
        })}
      </ChartPopupSurface>
    </div>,
    document.body,
  );
}

export function ChartTimeToolbar({
  chart,
  candles,
  onLoadCandlesAroundTime,
  onTimeZoneChange,
}: {
  chart: IChartApi | null;
  candles: Candle[];
  onLoadCandlesAroundTime?: (time: number) => Promise<LoadedGoToHistory>;
  onTimeZoneChange?: (timeZone: string | undefined) => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [goToOpen, setGoToOpen] = useState(false);
  const [goToAnchor, setGoToAnchor] = useState<ElementAnchor | null>(null);
  const [timeZoneOpen, setTimeZoneOpen] = useState(false);
  const [timeZoneAnchor, setTimeZoneAnchor] = useState<ElementAnchor | null>(null);
  const timeZoneId = useAtomValue(chartTimeZoneAtom);
  const setTimeZoneId = useSetAtom(setChartTimeZoneAtom);
  const setResolvedTimeZone = useSetAtom(resolvedChartTimeZoneAtom);
  const [goToMarker, setGoToMarker] = useState<GoToMarkerState | null>(null);
  const clearGoToMarker = useCallback(() => setGoToMarker(null), []);
  const [lastGoToSelection, setLastGoToSelection] =
    useState<GoToSelection | null>(null);
  const [pendingGoToNavigation, setPendingGoToNavigation] =
    useState<PendingGoToNavigation | null>(null);
  const [activeShortcut, setActiveShortcut] =
    useState<TimeRangeShortcut | null>(null);
  const [navigationCatalog, setNavigationCatalog] =
    useState<TimeNavigationCatalog | null>(null);
  const [tooltipState, setTooltipState] =
    useState<ShortcutTooltipState | null>(null);
  /** Guards `setActiveShortcut` against out-of-order shortcut resolutions. */
  const shortcutRequestId = useRef(0);
  const goToTriggerRef = useRef<HTMLButtonElement>(null);
  const timeframe = useAtomValue(timeframeAtom);
  const appLanguage = useAtomValue(appLanguageAtom);
  const loading = useAtomValue(loadingAtom);
  const setCrosshair = useSetAtom(setCrosshairAtom);
  const backendExchangeTimeZone = navigationCatalog?.timeZone?.exchange;
  const activeTimeZone = chartTimeZoneToIntlTimeZone(
    timeZoneId,
    backendExchangeTimeZone,
  );

  useEffect(() => {
    // The active formatter uses the browser zone when no exchange zone is
    // available. Publish that same fallback for the other chart panes.
    setResolvedTimeZone(activeTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    onTimeZoneChange?.(activeTimeZone);
  }, [activeTimeZone, onTimeZoneChange, setResolvedTimeZone]);

  useEffect(() => {
    let cancelled = false;
    getTimeNavigationCatalog()
      .then((catalog) => {
        if (!cancelled) setNavigationCatalog(catalog);
      })
      .catch(() => {
        if (!cancelled) setNavigationCatalog(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const hotkey = navigationCatalog?.goTo.hotkey;
    if (!hotkey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== hotkey.key.toLowerCase() ||
        event.altKey !== hotkey.altKey ||
        !chart ||
        loading ||
        candles.length === 0
      ) {
        return;
      }
      event.preventDefault();
      setGoToAnchor(null);
      setGoToOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [candles.length, chart, loading, navigationCatalog]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const applyShortcutViewport = useCallback(
    (resolution: TimeNavigationResolution) => {
      if (!chart) return false;
      const viewport = getChartViewportController(chart);
      if (!viewport) return false;
      if (resolution.mode === "all") {
        viewport.fitContent("time-navigation");
        setActiveShortcut(resolution.shortcut);
        clearChartCrosshair(chart, () => setCrosshair(null));
        return true;
      }
      if (resolution.from == null || resolution.to == null) return false;
      viewport.setTimeRange(
        {
          from: resolution.from as UTCTimestamp,
          to: resolution.to as UTCTimestamp,
        },
        "time-navigation",
      );
      setActiveShortcut(resolution.shortcut);
      clearChartCrosshair(chart, () => setCrosshair(null));
      return true;
    },
    [chart, setCrosshair],
  );

  const jumpShortcut = async (shortcut: TimeRangeShortcut) => {
    if (!chart) return;
    const anchorTime = candles[candles.length - 1]?.time;
    if (!anchorTime) return;
    shortcutRequestId.current += 1;
    const requestId = shortcutRequestId.current;
    let resolution: TimeNavigationResolution;
    try {
      resolution = await resolveTimeNavigationShortcut(shortcut, anchorTime);
    } catch {
      return;
    }
    if (requestId !== shortcutRequestId.current) return;

    // Range shortcuts only move the visible window. They must never swap the
    // series timeframe (BUG-007): doing so replaced the user's daily chart with
    // a 2H one and disabled the range row while the new series loaded. The
    // resolution therefore carries `timeframe: null`, and there is no new
    // series to wait for, so the viewport is applied immediately instead of
    // through a pending request that could never be satisfied.
    applyShortcutViewport(resolution);
  };

  const showShortcutTooltip = (
    event:
      | MouseEvent<HTMLButtonElement>
      | FocusEvent<HTMLButtonElement>,
    shortcut: TimeNavigationShortcut,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltipState({
      text: shortcut.tooltip,
      left: rect.left + rect.width / 2,
      top: rect.top - 8,
    });
  };

  const openGoTo = (event: MouseEvent<HTMLButtonElement>) => {
    setGoToAnchor(elementAnchorFromRect(event.currentTarget.getBoundingClientRect()));
    setGoToOpen(true);
  };

  const closeGoTo = useCallback(() => {
    setGoToOpen(false);
    window.requestAnimationFrame(() => goToTriggerRef.current?.focus());
  }, []);

  const requestGoToNavigation = useCallback(async (requestedTime: number) => {
    let resolvedTime: number | undefined;
    if (candlesCoverGoToTime(candles, requestedTime)) {
      const index = firstCandleIndexAtOrAfter(candles, requestedTime);
      resolvedTime = index == null ? undefined : candles[index]?.time;
    }

    if (resolvedTime == null) {
      if (!onLoadCandlesAroundTime) {
        throw new Error("The selected date is outside the loaded chart history");
      }
      const loaded = await onLoadCandlesAroundTime(requestedTime);
      resolvedTime = loaded.resolvedTime;
    }

    if (!Number.isFinite(resolvedTime)) {
      throw new Error("No tradable candle exists at or after the selected time");
    }
    setLastGoToSelection({ time: requestedTime });
    setPendingGoToNavigation({
      id: Date.now(),
      requestedTime,
      resolvedTime,
    });
  }, [candles, onLoadCandlesAroundTime]);

  useEffect(() => {
    if (!chart || !pendingGoToNavigation) return;
    const index = candles.findIndex(
      (candle) => candle.time === pendingGoToNavigation.resolvedTime,
    );
    if (index < 0) return;
    const viewport = getChartViewportController(chart);
    if (!viewport) return;

    viewport.setLogicalRange(
      goToDateLogicalRange(
        index,
        chart.timeScale().getVisibleLogicalRange(),
      ),
      "time-navigation",
    );
    setGoToMarker({
      id: pendingGoToNavigation.id,
      time: pendingGoToNavigation.resolvedTime,
    });
    clearChartCrosshair(chart, () => setCrosshair(null));
    setActiveShortcut(null);
    setPendingGoToNavigation(null);
  }, [
    activeTimeZone,
    candles,
    chart,
    pendingGoToNavigation,
    setCrosshair,
  ]);

  const openTimeZoneMenu = (event: MouseEvent<HTMLButtonElement>) => {
    setTimeZoneAnchor(elementAnchorFromRect(event.currentTarget.getBoundingClientRect()));
    setTimeZoneOpen(true);
  };

  return (
    <>
          <div data-testid="chart-time-toolbar" className="chart-time-toolbar flex h-[38px] shrink-0 items-center border-t border-toolbar-divider bg-terminal-panel pl-2 pr-2 text-sm text-toolbar-ink dark:border-terminal-border dark:text-ink-muted">
            <div className="flex min-w-0 items-center gap-0 overflow-x-auto">
          {(navigationCatalog?.shortcuts ?? []).map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              disabled={!chart || loading || candles.length === 0}
              onClick={() => void jumpShortcut(shortcut.id)}
              onMouseEnter={(event) => showShortcutTooltip(event, shortcut)}
              onMouseLeave={() => setTooltipState(null)}
              onFocus={(event) => showShortcutTooltip(event, shortcut)}
              onBlur={() => setTooltipState(null)}
              className={cn(
                "h-[38px] shrink-0 rounded-sm px-[6px] font-normal transition-colors disabled:cursor-default disabled:text-ink-faint disabled:opacity-50 disabled:hover:bg-transparent",
                activeShortcut === shortcut.id
                  ? "bg-toolbar-active text-ink"
                  : "text-toolbar-ink hover:bg-toolbar-hover hover:text-toolbar-ink dark:text-ink-muted dark:hover:bg-terminal-hover dark:hover:text-ink",
              )}
            >
              {timeRangeShortLabel(shortcut.id, appLanguage)}
            </button>
          ))}
          <div className="mx-1 h-[22px] w-px shrink-0 bg-toolbar-divider dark:h-4 dark:bg-terminal-border" />
          <button
            ref={goToTriggerRef}
            type="button"
            disabled={!chart || loading || candles.length === 0}
            aria-label="Go to"
            title={`Go to${navigationCatalog ? ` (${navigationCatalog.goTo.hotkey.label})` : ""}`}
            onClick={openGoTo}
            className="flex h-[38px] w-7 shrink-0 items-center justify-center rounded-sm text-toolbar-ink transition-colors hover:bg-toolbar-hover hover:text-toolbar-ink disabled:cursor-default disabled:text-ink-faint disabled:opacity-50 disabled:hover:bg-transparent dark:text-ink-muted dark:hover:bg-terminal-hover dark:hover:text-ink"
          >
            <CalendarDays size={18} strokeWidth={1.6} />
          </button>
        </div>
        <button
          type="button"
          aria-label="Select time zone"
          title="Time zone"
          onClick={openTimeZoneMenu}
          className="ml-auto hidden h-[38px] shrink-0 rounded-sm px-[6px] font-normal text-sm tabular-nums text-toolbar-ink transition-colors hover:bg-toolbar-hover hover:text-toolbar-ink dark:text-ink-muted dark:hover:bg-terminal-hover dark:hover:text-ink sm:block"
        >
          {formatClock(now, activeTimeZone, APP_LOCALES[appLanguage])} {formatUtcOffset(now, activeTimeZone)}
        </button>
      </div>
      {timeZoneOpen && (
        <TimeZoneMenu
          anchor={timeZoneAnchor}
          now={now}
          selected={timeZoneId}
          onSelect={(next) => {
            setTimeZoneId(next);
            setTimeZoneOpen(false);
          }}
          onClose={() => setTimeZoneOpen(false)}
        />
      )}
      {goToOpen && chart && (
        <GoToDialog
          candles={candles}
          timeZone={activeTimeZone}
          allowSpecificTime={canSelectGoToTime(
            timeframe,
            navigationCatalog?.goTo.specificTimeTimeframes ?? [],
          )}
          initialSelection={lastGoToSelection}
          anchor={goToAnchor}
          onApply={requestGoToNavigation}
          onClose={closeGoTo}
        />
      )}
      {chart && goToMarker && (
        <GoToJumpMarker
          key={goToMarker.id}
          chart={chart}
          marker={goToMarker}
          timeZone={activeTimeZone}
          onDone={clearGoToMarker}
        />
      )}
      {tooltipState &&
        createPortal(
          <div
            data-chart-ui
            className="pointer-events-none fixed z-95 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-terminal-border-strong bg-terminal-raised px-2.5 py-1.5 text-xs font-semibold text-ink shadow-terminal"
            style={{ left: tooltipState.left, top: tooltipState.top }}
          >
            {tooltipState.text}
          </div>,
          document.body,
        )}
    </>
  );
}

