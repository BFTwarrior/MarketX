"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarClock, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flag, Shuffle, CandlestickChart, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { themeAtom } from "@/store/uiStore";
import { getMarketDataState } from "@/store/marketDataStore";
import { symbolAtom, timeframeAtom } from "@/store/chartStore";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  replayLayoutModeAtom,
} from "@/store/replayLayoutStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { moveActiveReplayTo, startReplaySession } from "@/services/replay/replaySocket";
import { cn } from "@/utils/cn";
import { Dropdown } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import type { Candle } from "@/types";
import { ReplayTransportIcon } from "./ReplayTransportIcon";
import {
  beginReplayReselectionAtom,
  beginReplaySelectionAtom,
  replayIntervalChoiceAtom,
  replaySelectionModeAtom,
  replaySessionInputAt,
} from "./replayUiState";

const REPLAY_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

function toInputDateTime(timeSec?: number): string {
  if (!timeSec) return "";
  const date = new Date(timeSec * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The Replay entry point, shaped like TradingView's "选择K线" menu:
 *
 *   Select bar
 *   Date...
 *   Earliest available date
 *   Random bar
 *
 * The main button begins selection; its adjacent arrow opens the start menu.
 */
export function ReplayTimingMenu({ compact = false, candles = [] }: { compact?: boolean; candles?: Candle[] }) {
  const theme = useAtomValue(themeAtom);
  const light = theme === "light";
  const { t, language } = useI18n();
  const projection = useReplayClientProjection();
  const selection = useAtomValue(replaySelectionModeAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const layoutPreset = useAtomValue(chartLayoutPresetAtom);
  const replayMode = useAtomValue(replayLayoutModeAtom);
  const panes = useAtomValue(chartPanesAtom);
  const activeSlot = useAtomValue(activeChartSlotAtom);
  const cachedCandles = getMarketDataState().getCandles(symbol, timeframe) as Candle[];
  const availableCandles = candles.length > 0 ? candles : cachedCandles;
  const intervalChoice = useAtomValue(replayIntervalChoiceAtom);
  const beginSelect = useSetAtom(beginReplaySelectionAtom);
  const beginReselect = useSetAtom(beginReplayReselectionAtom);
  const snapshot = projection.snapshot;
  const currentTime = snapshot
    ? Math.floor(Date.parse(snapshot.simulatedTime) / 1000)
    : availableCandles.at(-1)?.time ?? Math.floor(Date.now() / 1000);
  const [dateMode, setDateMode] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(currentTime * 1000));
  const [dateInput, setDateInput] = useState(() => toInputDateTime(currentTime));
  const canReplay = availableCandles.length > 0 || Boolean(snapshot);
  // TradingView labels this control "选择K线" / "Select bar" at all times: it is
  // the entry point into Replay, not a status readout. Swapping the text once a
  // session exists made the leftmost control read as a different button.
  const label = t("replayTiming.selectBar");

  const startAt = (time: number) => {
    if (!canReplay) return;
    void startReplaySession(
      replaySessionInputAt(
        time,
        { symbol, chartTimeframe: timeframe },
        replayMode,
        layoutPreset,
        1,
        { panes, activeSlot },
        intervalChoice,
      ),
    ).catch(() => undefined);
  };

  const moveTo = (time: number) => {
    if (!snapshot) {
      startAt(time);
      return;
    }
    const iso = new Date(time * 1000).toISOString();
    void moveActiveReplayTo(iso).catch(() => undefined);
  };

  const selectBar = () => {
    if (!canReplay) return;
    if (snapshot) beginReselect();
    else beginSelect();
  };

  const selectDate = () => {
    const time = new Date(dateInput).getTime();
    if (Number.isFinite(time)) moveTo(Math.floor(time / 1000));
  };

  const firstAvailable = snapshot?.tracks[0]?.dataset.firstAvailableTime ?? availableCandles[0]?.time;
  const lastAvailable = snapshot?.tracks[0]?.dataset.lastAvailableTime ?? availableCandles.at(-1)?.time;
  const firstAvailableSeconds = typeof firstAvailable === "number"
    ? firstAvailable
    : firstAvailable ? Date.parse(firstAvailable) / 1000 : undefined;
  const lastAvailableSeconds = typeof lastAvailable === "number"
    ? lastAvailable
    : lastAvailable ? Date.parse(lastAvailable) / 1000 : undefined;

  const selectedDate = dateInput.slice(0, 10) || toInputDateTime(currentTime).slice(0, 10);
  const selectedTime = dateInput.slice(11, 16) || "00:00";
  const openDateDialog = (close: () => void) => {
    const value = `${toInputDateTime(currentTime).slice(0, 10)}T00:00`;
    setDateInput(value);
    setCalendarMonth(new Date(`${value.slice(0, 10)}T00:00:00`));
    close();
    setDateMode(true);
  };

  return (
    <>
      <div className="flex h-[38px] shrink-0 items-center">
        <button
          type="button"
          data-replay-select-bar
          onClick={selectBar}
          disabled={!canReplay}
          title={t("replayTiming.label")}
          className={cn("flex h-[38px] w-[95px] shrink-0 items-center gap-1 rounded-[3px] pl-[5px] text-[14px] font-normal text-ink hover:bg-terminal-hover disabled:opacity-40", selection !== "idle" && "bg-terminal-hover")}
        >
          <ReplayTransportIcon kind="select" />
          <span className="whitespace-nowrap">{label}</span>
        </button>
      <Dropdown
        align="left"
        alignOffset={compact ? 97 : 0}
        width={compact ? 140 : 184}
        panelClassName={cn(
          "rounded-[4px] py-[5px] backdrop-blur-none",
          light
            ? "border-[#d1d4dc] bg-white text-[#0f0f0f] shadow-[0_2px_4px_rgba(0,0,0,.2)]"
            : "border-[#303030] bg-[#1e1e1e] text-[#d1d4dc] shadow-[0_4px_14px_rgba(0,0,0,.28)]",
        )}
        panelStyle={{ fontFamily: REPLAY_FONT_STACK, ...(light ? { boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)" } : {}) }}
        trigger={(open) => (
          <button type="button" data-replay-start-menu aria-label={t("replayTiming.startPoint")} title={t("replayTiming.startPoint")} className={cn("flex h-[38px] w-6 shrink-0 items-center justify-center rounded-[3px] text-ink hover:bg-terminal-hover", open && "bg-terminal-hover")}>
            <ChevronDown size={10} strokeWidth={1.5} />
          </button>
        )}
      >
        {(close) => (
          <div className="py-0">
            <div className={cn("flex h-6 items-center px-3 text-xs leading-4", light ? "text-[#6a6a6a]" : "text-[#a6a6a6]")}>{t("replayTiming.startPoint")}</div>
            <TimingItem light={light} icon={<CandlestickChart size={16} />} label={t("replayTiming.barOption")} onClick={() => { selectBar(); close(); }} disabled={!canReplay} />
            <TimingItem light={light} icon={<CalendarClock size={16} />} label={t("replayTiming.selectDate")} onClick={() => openDateDialog(close)} disabled={!canReplay} />
            <TimingItem light={light} icon={<Flag size={16} />} label={t("replayTiming.firstDay")} onClick={() => { if (firstAvailableSeconds != null) moveTo(firstAvailableSeconds); close(); }} disabled={!canReplay || firstAvailableSeconds == null} />
            <TimingItem icon={<Shuffle size={16} />} label={t("replayTiming.randomBar")} onClick={() => {
              const from = firstAvailableSeconds ?? Date.now() / 1000 - 30 * 86400;
              const to = lastAvailableSeconds ?? Date.now() / 1000;
              if (candles.length > 0 && !snapshot) startAt(candles[Math.floor(Math.random() * candles.length)]!.time);
              else moveTo(Math.floor(from + Math.random() * Math.max(1, to - from)));
              close();
            }} disabled={!canReplay} light={light} />
          </div>
        )}
      </Dropdown>
      </div>

      {dateMode && typeof document !== "undefined" && createPortal(
        <ReplayDateDialog
          light={light}
          title={t("replayTiming.dateSelection")}
          firstDateLabel={t("replayTiming.firstCalendarDate")}
          cancelLabel={t("common.cancel")}
          selectLabel={t("replayTiming.confirmDate")}
          valueDate={selectedDate}
          valueTime={selectedTime}
          month={calendarMonth}
          firstAvailable={firstAvailableSeconds}
          lastAvailable={lastAvailableSeconds}
          onDateChange={(date) => {
            setDateInput(`${date}T${selectedTime}`);
            const parsed = new Date(`${date}T00:00:00`);
            if (Number.isFinite(parsed.getTime())) setCalendarMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
          }}
          onTimeChange={(time) => setDateInput(`${selectedDate}T${time}`)}
          onMonthChange={setCalendarMonth}
          onCancel={() => setDateMode(false)}
          onChooseEarliest={() => {
            if (firstAvailableSeconds == null) return;
            const first = new Date(firstAvailableSeconds * 1000);
            const value = toInputDateTime(firstAvailableSeconds);
            setDateInput(value);
            setCalendarMonth(new Date(first.getFullYear(), first.getMonth(), 1));
          }}
          onSelect={() => { selectDate(); setDateMode(false); }}
        />,
        document.body,
      )}
    </>
  );
}

function TimingItem({
  icon,
  label,
  onClick,
  disabled,
  light = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  light?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group flex h-[34px] w-full items-center gap-2.5 px-3 text-left text-[14px] transition-colors disabled:pointer-events-none disabled:opacity-40",
        light
          ? "text-[#0f0f0f] hover:bg-[#2e2e2e] hover:text-white"
          : "text-[#d1d4dc] hover:bg-[#f0f0f0] hover:text-[#131722]",
      )}
    >
      <span className={cn("flex w-4 shrink-0 items-center justify-center", light ? "text-[#6a6a6a] group-hover:text-white" : "text-[#a6a6a6] group-hover:text-[#131722]")}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function localDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function ReplayDateDialog({
  light,
  title,
  firstDateLabel,
  cancelLabel,
  selectLabel,
  valueDate,
  valueTime,
  month,
  firstAvailable,
  lastAvailable,
  onDateChange,
  onTimeChange,
  onMonthChange,
  onCancel,
  onChooseEarliest,
  onSelect,
}: {
  light: boolean;
  title: string;
  firstDateLabel: string;
  cancelLabel: string;
  selectLabel: string;
  valueDate: string;
  valueTime: string;
  month: Date;
  firstAvailable?: number;
  lastAvailable?: number;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  onMonthChange: (month: Date) => void;
  onCancel: () => void;
  onChooseEarliest: () => void;
  onSelect: () => void;
}) {
  const { t, locale } = useI18n();
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const leadingBlankDays = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const firstKey = firstAvailable == null ? undefined : localDateKey(new Date(firstAvailable * 1000));
  const lastKey = lastAvailable == null ? undefined : localDateKey(new Date(lastAvailable * 1000));
  const weekdayFormatter = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const monday = new Date(2024, 0, 1);
  const weekDays = Array.from({ length: 7 }, (_, index) => weekdayFormatter.format(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index)));
  // Intl already renders the TradingView month heading in every shipped
  // language ("10月 2026", "October 2026", "2026年10月", …).
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(month);
  const selected = new Date(`${valueDate}T00:00:00`);
  const selectedDay = selected.getFullYear() === year && selected.getMonth() === monthIndex ? selected.getDate() : -1;

  return (
    <div className={cn("fixed inset-0 z-[100] flex items-center justify-center bg-transparent p-3", light ? "text-[#131722]" : "text-[#d1d4dc]")} style={{ fontFamily: REPLAY_FONT_STACK }} onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="replay-date-title" className={cn("flex h-[583px] w-[302px] max-h-[calc(100dvh-24px)] flex-col overflow-hidden rounded-[6px] shadow-[0_2px_12px_rgba(0,0,0,.28)]", light ? "border border-[#e0e3eb] bg-white text-[#131722]" : "border-0 bg-[#131313] text-[#b8b8b8]")}>
        <header className="flex h-[68px] shrink-0 items-center justify-between px-5">
          <h2 id="replay-date-title" className="text-[18px] font-semibold leading-6">{title}</h2>
          <button type="button" aria-label={cancelLabel} onClick={onCancel} className={cn("flex h-8 w-8 items-center justify-center rounded-[3px]", light ? "hover:bg-[#f0f3fa]" : "hover:bg-[#2a2e39]")}><X size={19} strokeWidth={1.5} /></button>
        </header>
        <div className="mx-5 flex h-[36px] shrink-0 items-center gap-3">
          <label className="relative flex h-[34px] w-[150px] items-center">
            <input aria-label={t("replayTiming.dateField")} type="text" inputMode="numeric" placeholder="YYYY-MM-DD" value={valueDate} onChange={(event) => onDateChange(event.target.value)} className={cn("h-[34px] w-full rounded-[4px] border pl-2 pr-8 text-[14px] outline-none focus:border-[#2962ff] focus:ring-1 focus:ring-[#2962ff]", light ? "border-[#d1d4dc] bg-white text-[#131722]" : "border-[#555] bg-transparent text-[#b8b8b8]")} />
            <CalendarDays size={15} aria-hidden className={cn("pointer-events-none absolute right-2", light ? "text-[#5d606b]" : "text-[#9598a1]")} />
          </label>
          <input aria-label={t("replayTiming.timeField")} type="time" value={valueTime} onChange={(event) => onTimeChange(event.target.value)} className={cn("h-[34px] min-w-0 flex-1 rounded-[4px] border px-2 text-[14px] outline-none focus:border-[#2962ff] focus:ring-1 focus:ring-[#2962ff]", light ? "border-[#d1d4dc] bg-white text-[#131722]" : "border-[#555] bg-transparent text-[#b8b8b8]")} />
        </div>
        <div className="mx-5 mt-4 flex h-8 shrink-0 items-center justify-between">
          <button type="button" aria-label={t("replayTiming.previousMonth")} onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))} className={cn("flex h-7 w-7 items-center justify-center rounded-[3px]", light ? "hover:bg-[#f0f3fa]" : "hover:bg-[#2a2e39]")}><ChevronLeft size={17} /></button>
          <span className="text-base font-normal">{monthLabel}</span>
          <button type="button" aria-label={t("replayTiming.nextMonth")} onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))} className={cn("flex h-7 w-7 items-center justify-center rounded-[3px]", light ? "hover:bg-[#f0f3fa]" : "hover:bg-[#2a2e39]")}><ChevronRight size={17} /></button>
        </div>
        <div className={cn("mx-5 mt-1 grid h-[22px] shrink-0 grid-cols-7 items-center rounded-[6px] text-center text-sm", light ? "bg-[#f2f2f2] text-[#666]" : "bg-[#222] text-[#8c8c8c")}>
          {weekDays.map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="mx-5 grid shrink-0 grid-cols-7 auto-rows-[34px] text-center">
          {Array.from({ length: leadingBlankDays }, (_, index) => <span key={`blank-${index}`} />)}
          {Array.from({ length: daysInMonth }, (_, index) => {
            const day = index + 1;
            const dayKey = localDateKey(new Date(year, monthIndex, day));
            const unavailable = (firstKey != null && dayKey < firstKey) || (lastKey != null && dayKey > lastKey);
            return <button key={day} type="button" disabled={unavailable} aria-pressed={selectedDay === day} onClick={() => onDateChange(dayKey)} className={cn("mx-auto my-auto flex h-[34px] w-[34px] items-center justify-center rounded-[8px] border text-base font-normal", valueDate === dayKey ? light ? "border-[#222] bg-[#222] text-white" : "border-[#f2f2f2] bg-[#f2f2f2] text-black" : "border-transparent", valueDate !== dayKey && (light ? "text-[#131722] hover:bg-[#f0f0f0]" : "text-[#b8b8b8] hover:bg-[#222]"), unavailable && (light ? "text-[#b2b5be] disabled:hover:bg-transparent" : "text-[#555] disabled:hover:bg-transparent"))}>
              {day}
            </button>;
          })}
        </div>
        <div className={cn("mt-auto flex h-[66px] shrink-0 items-center justify-center border-t", light ? "border-[#e0e3eb]" : "border-[#303030]")}>
          <button type="button" disabled={firstAvailable == null} onClick={onChooseEarliest} className={cn("h-10 rounded-[8px] px-4 text-base font-normal disabled:opacity-40", light ? "bg-[#f2f2f2] text-black hover:bg-[#e8e8e8]" : "bg-[#222] text-white hover:bg-[#333]")}>{firstDateLabel}</button>
        </div>
        <footer className={cn("flex h-[66px] shrink-0 items-center justify-end gap-2 border-t px-5", light ? "border-[#e0e3eb]" : "border-[#303030]")}>
          <button type="button" onClick={onCancel} className={cn("h-[34px] min-w-14 rounded-[8px] border px-3 text-[14px] font-normal", light ? "border-[#222] bg-transparent text-[#222] hover:bg-[#f2f2f2]" : "border-white bg-transparent text-white hover:bg-white/10")}>{cancelLabel}</button>
          <button type="button" onClick={onSelect} className={cn("h-[34px] min-w-14 rounded-[8px] border px-3 text-[14px] font-normal", light ? "border-[#222] bg-[#222] text-white hover:bg-[#333]" : "border-[#f2f2f2] bg-[#f2f2f2] text-black hover:bg-white")}>{selectLabel}</button>
        </footer>
      </section>
    </div>
  );
}
