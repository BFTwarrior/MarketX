"use client";

import { useLayoutEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import type { IChartApi } from "lightweight-charts";
import type { AppLanguage } from "@/i18n/localization";
import type { Theme } from "@/store/uiStore";
import type { Timeframe } from "@/types";
import { chartPriceScaleRawWidth } from "./chartPriceScaleSide";
import { subscribeChartRender } from "./chartRenderSync";
import { chartColors, makeTimeFormatter } from "./chartTheme";
import { installChartTimeLock } from "./chartTimeLock";

type Props = {
  chart: IChartApi;
  container: HTMLElement;
  time: number;
  timeframe: Timeframe;
  timeZone?: string;
  language: AppLanguage;
  theme: Theme;
};

export function ChartLockedTimeLine({ chart, container, time, timeframe, timeZone, language, theme }: Props) {
  const [position, setPosition] = useState<{ x: number; axisHeight: number } | null>(null);
  useLayoutEffect(() => {
    const { visible: originalVisible, labelVisible: originalLabelVisible } = chart.options().crosshair.vertLine;
    let frame = 0;
    const left = () => chartPriceScaleRawWidth(chart, "left");
    const lock = installChartTimeLock(chart, time, left, (x) => {
      const start = left();
      const end = start + chart.timeScale().width();
      const next = x !== null && x >= start && x <= end
        ? { x, axisHeight: chart.timeScale().height() }
        : null;
      setPosition((previous) => previous?.x === next?.x && previous?.axisHeight === next?.axisHeight ? previous : next);
    });
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(lock.update);
    };
    const unsubscribe = subscribeChartRender(chart, schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      unsubscribe();
      lock.dispose();
      chart.applyOptions({ crosshair: { vertLine: { visible: originalVisible, labelVisible: originalLabelVisible } } });
    };
  }, [chart, container, time]);
  if (!position) return null;
  const colors = chartColors(theme);
  const zone = timeZone === "exchange" ? undefined : timeZone;
  const label = timeframe === "1D" && language === "zh"
    ? formatLockedDailyDate(time, zone)
    : makeTimeFormatter(timeframe, zone, language)(time);
  const labelBottom = Math.max(0, position.axisHeight - 23);
  return <div data-chart-locked-time={time} aria-label={label} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
    <div data-chart-lock-line style={{ position: "absolute", left: position.x, top: 0, bottom: position.axisHeight, width: 1, backgroundImage: `repeating-linear-gradient(to bottom, ${colors.crosshair} 0px, ${colors.crosshair} 5px, transparent 5px, transparent 11px)` }} />
    <div data-chart-lock-icon style={{ position: "absolute", left: position.x, bottom: labelBottom + 22, transform: "translateX(-50%)", color: colors.crosshair, height: 14, lineHeight: 0 }}><LockKeyhole size={14} aria-hidden="true" /></div>
    <div data-chart-lock-label style={{ position: "absolute", left: position.x, bottom: labelBottom, transform: "translateX(-50%)", background: colors.timeLabelBg, color: "white", height: 22, padding: "0 5px", display: "flex", alignItems: "center", whiteSpace: "nowrap", fontSize: 12 }}>{label}</div>
  </div>;
}

/** Match the measured Chinese daily lock label without changing ordinary crosshair labels. */
function formatLockedDailyDate(time: number, timeZone?: string): string {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date(time * 1000));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("weekday")} ${value("year")}-${value("month")}-${value("day")}`;
}
