"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
} from "react";
import { createPortal } from "react-dom";
import type { IChartApi, UTCTimestamp } from "lightweight-charts";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Loader2, X } from "lucide-react";
import { useAtomValue } from "jotai";
import type { Candle } from "@/types";
import { APP_LOCALES } from "@/i18n/localization";
import { appLanguageAtom } from "@/store/localeStore";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { cn } from "@/utils/cn";
import { focusFirstWithin, trapFocusWithin } from "@/utils/focusManagement";
import {
  calendarCells,
  canSelectGoToTime,
  candlesCoverGoToTime,
  chartTimeZoneToIntlTimeZone,
  firstCandleIndexAtOrAfter,
  formatDateInput,
  formatGoToMarkerLabel,
  goToDialogPosition,
  parseLocalDateTime,
  goToSelectionDraft,
  type ChartTimeZoneOption,
  type ElementAnchor,
  type GoToSelection,
} from "./chartTimeNavigation";
import {
  GO_TO_DIALOG_SIZE,
  WEEKDAYS_BY_LANG,
  defaultGoToDraft,
  formatClock,
  inputShell,
  monthFromDateInput,
  monthTitle,
  type GoToMarkerState,
} from "./chartTimeToolbarModel";

/**
 * The date/time toolbar's floating surfaces: the Go-To dialog with its date and
 * time inputs, and the transient jump marker dropped on the chart.
 *
 * Extracted from `ChartTimeToolbar.tsx`. All four are controlled — the toolbar
 * owns the draft and passes `onChange`/`onApply`/`onClose` — so nothing had to be
 * lifted to move them.
 *
 * Rule for future work: props in, markup out. Chart handles arrive as props; no
 * atom reads here.
 */

export function GoToDialog({
  candles,
  timeZone,
  allowSpecificTime,
  initialSelection,
  anchor,
  onApply,
  onClose,
}: {
  candles: Candle[];
  timeZone?: string;
  allowSpecificTime: boolean;
  initialSelection: GoToSelection | null;
  anchor: ElementAnchor | null;
  onApply: (time: number) => Promise<void>;
  onClose: () => void;
}) {
  const appLanguage = useAtomValue(appLanguageAtom);
  const defaults = useMemo(() => {
    const base = defaultGoToDraft(candles, timeZone);
    if (!initialSelection) return base;
    const remembered = goToSelectionDraft(initialSelection, timeZone);
    return {
      ...base,
      ...remembered,
      month: monthFromDateInput(remembered.singleDate),
    };
  }, [candles, initialSelection, timeZone]);
  const [singleDate, setSingleDate] = useState(defaults.singleDate);
  const [singleTime, setSingleTime] = useState(defaults.singleTime);
  const [month, setMonth] = useState(defaults.month);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const cells = calendarCells(month.getFullYear(), month.getMonth());
  const selectedDate = singleDate;
  const todayDate = formatDateInput(Date.now(), timeZone);

  const setMonthFromDateDraft = (value: string) => {
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(value);
    if (!match) return;
    setMonth(new Date(Number(match[1]), Number(match[2]) - 1, 1));
  };

  const pickDate = (date: string) => {
    setSingleDate(date);
    setApplyError(null);
  };

  const apply = async () => {
    const targetTime = parseLocalDateTime(
      singleDate,
      allowSpecificTime ? singleTime : "00:00",
      timeZone,
    );
    if (targetTime == null) {
      setApplyError("Enter a valid date and time");
      return;
    }
    setApplyError(null);
    setIsApplying(true);
    try {
      await onApply(targetTime);
      setIsApplying(false);
      onClose();
    } catch (error) {
      setApplyError(
        error instanceof Error ? error.message : "Unable to load the selected date",
      );
      setIsApplying(false);
    }
  };

  const shiftMonth = (delta: number) => {
    setMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const initialPosition = useCallback(
    () =>
      goToDialogPosition(
        anchor ?? {
          left: 16,
          top: window.innerHeight - 40,
          right: 48,
          bottom: window.innerHeight - 12,
        },
        { width: window.innerWidth, height: window.innerHeight },
        GO_TO_DIALOG_SIZE,
      ),
    [anchor],
  );
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } =
    useDraggableDialog({ initialPosition });

  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      focusFirstWithin(dialogRef.current, '[aria-label="Date"]'),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [dialogRef]);

  const dialog = (
    <div
      data-chart-ui
      className="platform-dialog-overlay fixed inset-0 z-900 bg-(--scrim)/70 backdrop-blur-[2px]"
      onMouseDown={isApplying ? undefined : onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="go-to-dialog-title"
        aria-busy={isApplying}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !isApplying) {
            event.preventDefault();
            onClose();
            return;
          }
          trapFocusWithin(event);
        }}
        className="platform-dialog fixed w-[326px] overflow-hidden rounded-2xl border border-terminal-border-strong bg-terminal-raised text-ink shadow-floating"
        style={dialogStyle}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div
          data-dialog-header
          {...dragHandleProps}
          className={cn(
            "flex h-14 items-center justify-between border-b border-terminal-border px-5",
            dragHandleClassName,
          )}
        >
          <div id="go-to-dialog-title" className="text-lg font-semibold tracking-[-0.02em] text-ink">Go to</div>
          <button
            type="button"
            aria-label="Close"
            disabled={isApplying}
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <div data-dialog-body className="overflow-y-auto px-5 pt-4">
          <div className="mb-4 grid grid-cols-[minmax(0,1fr)_88px] gap-2">
            <DateInput
              value={singleDate}
              onChange={(value) => {
                setSingleDate(value);
                setMonthFromDateDraft(value);
                setApplyError(null);
              }}
            />
            <TimeInput
              value={allowSpecificTime ? singleTime : "00:00"}
              onChange={(value) => {
                setSingleTime(value);
                setApplyError(null);
              }}
              disabled={!allowSpecificTime}
            />
          </div>

          {applyError && (
            <p role="alert" className="-mt-2 mb-2 text-xs font-medium text-bear">
              {applyError}
            </p>
          )}

          <div className="mb-3 flex h-8 items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink"
            >
              <ChevronLeft size={20} />
            </button>
            <div className="text-sm font-semibold text-ink">
              {monthTitle(month, APP_LOCALES[appLanguage])}
            </div>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="mb-2 grid grid-cols-7 rounded-xl bg-terminal-panel-2 py-1.5 text-center text-[12px] font-semibold text-ink-faint">
            {(WEEKDAYS_BY_LANG[appLanguage] ?? WEEKDAYS_BY_LANG.en).map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1 pb-[78px] text-center text-[16px] font-semibold">
            {cells.map((cell) => {
              const selected = cell.date === selectedDate;
              const today = cell.date === todayDate;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => pickDate(cell.date)}
                  className={cn(
                    "mx-auto flex h-9 w-9 items-center justify-center rounded-md border-b-4 border-transparent",
                    cell.inMonth ? "text-ink" : "text-ink-faint",
                    selected && "bg-brand font-bold text-(--accent-contrast)",
                    !selected && today && "border-brand",
                    !selected && "hover:bg-terminal-hover",
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        <div data-dialog-footer className="absolute bottom-0 left-0 right-0 flex h-16 items-center justify-end gap-3 border-t border-terminal-border bg-terminal-raised px-5">
          <button
            type="button"
            disabled={isApplying}
            onClick={onClose}
            className="h-10 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink hover:bg-terminal-hover disabled:cursor-wait disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => void apply()}
            className="flex h-10 min-w-[68px] items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:cursor-wait disabled:opacity-70"
          >
            {isApplying && <Loader2 size={15} className="animate-spin" />}
            {isApplying ? "Loading" : "Go to"}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}

export function DateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={inputShell()}>
      <input
        aria-label="Date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent tabular-nums outline-hidden focus-visible:outline-hidden!"
      />
      <CalendarDays size={16} className="shrink-0 text-ink-faint" />
    </label>
  );
}

export function TimeInput({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className={inputShell(disabled ? "opacity-50" : undefined)}>
      <input
        aria-label="Time"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent tabular-nums outline-hidden focus-visible:outline-hidden! disabled:cursor-default"
      />
      <Clock3 size={16} className="shrink-0 text-ink-faint" />
    </label>
  );
}

export function GoToJumpMarker({
  chart,
  marker,
  timeZone,
  onDone,
}: {
  chart: IChartApi;
  marker: GoToMarkerState;
  timeZone?: string;
  onDone: () => void;
}) {
  const [position, setPosition] = useState<{
    x: number;
    top: number;
    bottom: number;
    chipTop: number;
  } | null>(null);

  useEffect(() => {
    let frame = 0;
    let disposed = false;
    const start = performance.now();
    const timeout = window.setTimeout(onDone, 3600);
    const chartElement = chart.chartElement();
    const chartScope = chartElement.parentElement ?? chartElement;

    const dismissOnChartInteraction = () => {
      if (!disposed) onDone();
    };

    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissOnChartInteraction();
    };

    const project = () => {
      if (disposed) return;
      const x = chart.timeScale().timeToCoordinate(marker.time as UTCTimestamp);
      if (chartElement && x != null) {
        const rect = chartElement.getBoundingClientRect();
        const height = Math.max(0, rect.bottom - rect.top);
        setPosition({
          x: rect.left + x,
          top: rect.top,
          bottom: rect.bottom,
          chipTop: Math.min(Math.max(96, height * 0.14), 128),
        });
      }
      if (performance.now() - start < 700) {
        frame = window.requestAnimationFrame(project);
      }
    };

    frame = window.requestAnimationFrame(project);
    window.addEventListener("resize", project);
    // Listen on the chart wrapper, not only the Lightweight Charts element.
    // Drawing canvases and app overlays can sit as siblings above the chart; a
    // capture listener on the shared wrapper makes any chart interaction clear
    // the temporary Go-to chip just like TradingView.
    chartScope.addEventListener("pointerdown", dismissOnChartInteraction, true);
    chartScope.addEventListener("wheel", dismissOnChartInteraction, {
      capture: true,
      passive: true,
    });
    chartScope.addEventListener("touchstart", dismissOnChartInteraction, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", dismissOnEscape, true);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", project);
      chartScope.removeEventListener(
        "pointerdown",
        dismissOnChartInteraction,
        true,
      );
      chartScope.removeEventListener("wheel", dismissOnChartInteraction, true);
      chartScope.removeEventListener(
        "touchstart",
        dismissOnChartInteraction,
        true,
      );
      window.removeEventListener("keydown", dismissOnEscape, true);
    };
  }, [chart, marker.time, onDone]);

  if (!position) return null;

  return createPortal(
    <div
      data-chart-ui
      className="pointer-events-none fixed z-80"
      style={{
        left: position.x,
        top: position.top,
        height: Math.max(0, position.bottom - position.top),
      }}
    >
      <div className="h-full border-l border-dashed border-terminal-border-strong/80" />
      <div
        className="absolute left-0 -translate-x-1/2 whitespace-pre rounded-lg border border-terminal-border-strong bg-terminal-raised px-2.5 py-1.5 text-center text-[12px] font-semibold leading-[16px] text-ink shadow-floating"
        style={{ top: position.chipTop }}
      >
        {formatGoToMarkerLabel(marker.time, timeZone)}
        <span className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[5px] border-x-transparent border-t-terminal-border-strong" />
      </div>
    </div>,
    document.body,
  );
}
