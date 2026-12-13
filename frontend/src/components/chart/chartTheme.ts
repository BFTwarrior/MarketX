import type { Theme } from "@/store/uiStore";
import { TF_SECONDS, type Timeframe } from "../../types";
import type { TickMarkFormatter } from "lightweight-charts";
import { APP_LOCALES, type AppLanguage } from "../../i18n/localization";

/**
 * Canvas-safe mirror of the semantic CSS theme. Keep this contract in sync
 * with globals.css; Lightweight Charts cannot consume CSS variables directly.
 */
export function chartColors(theme: Theme) {
  const dark = theme === "dark";
  return {
    background: dark ? "#000000" : "#ffffff",
    text: dark ? "#f2f2f2" : "#0f0f0f",
    axisText: dark ? "#b8b8b8" : "#0f0f0f",
    // TradingView's light-theme grid ink is measured as RGB 213,213,213.
    // Lightweight Charts draws SparseDotted with an opaque canvas stroke, so
    // keep the input color equal to the observed TradingView color instead of
    // compensating for an unverified alpha blend.
    grid: dark ? "rgba(242,242,242,0.20)" : "#d5d5d5",
    // Lightweight Charts vertical SparseDotted strokes smear a 1px dot across
    // two rows at ~50% opacity on light backgrounds; 0.40 of rgb(34,34,34)
    // composites to ~rgb(211,211,211), matching TradingView and nativePriceAxis.
    vertGrid: dark ? "rgba(242,242,242,0.20)" : "rgba(34,34,34,0.40)",
    // Time-scale separator. TradingView draws this one line at a barely-there
    // neutral grey (measured RGB 235,235,235); our #d9e0eb was both darker and
    // blue-tinted. The price axis draws no vertical border at all — see
    // `mainPriceScaleOptions`.
    border: dark ? "#303030" : "#ebebeb",
    // Both cursor tags use the same dark surface in the light chart.
    crosshair: dark ? "rgba(184,184,184,0.72)" : "#9c9c9c",
    crosshairLabelBg: dark ? "#464646" : "#000000",
    timeLabelBg: dark ? "#464646" : "#000000",
    // Candles — TradingView's current palette uses the same bull/bear pair
    // in both themes (#089981 / #f23645)
    bull: "#089981",
    bear: "#f23645",
    volumeBull: dark ? "rgba(8,153,129,0.38)" : "rgba(8,153,129,0.30)",
    volumeBear: dark ? "rgba(242,54,69,0.38)" : "rgba(242,54,69,0.30)",
  };
}

type ZonedTimeParts = {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
};

function zonedTimeParts(
  date: Date,
  timeZone?: string,
  locale = "en-US",
): ZonedTimeParts {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  };
  if (timeZone) options.timeZone = timeZone;
  const parts = new Intl.DateTimeFormat(locale, options).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/**
 * TradingView's initial candle density, shared by every timeframe. Measured on
 * the reference chart: consecutive 1-minute bodies sit 9px apart (7-8px body,
 * 1-2px gap), which is what makes a 1920px-wide chart show the same number of
 * bars as TV. The previous 16px default showed roughly half as many.
 */
// Measured on TradingView 15m default view (`Alt+R`): 3h (12 bars) = 72px -> 6px/bar.
export const DEFAULT_BAR_SPACING = 6;

/**
 * Crosshair date and time in the selected locale, with a weekday on the
 * simplified Chinese intraday label. `timeZone` is the backend-owned
 * IANA display zone from the time-navigation catalog; the timestamp itself
 * remains the UTC Unix coordinate supplied by Lightweight Charts.
 */
export function makeTimeFormatter(
  tf: Timeframe,
  timeZone?: string,
  language: AppLanguage = "en",
) {
  const intraday = TF_SECONDS[tf] < 86400;
  const locale = APP_LOCALES[language] || "en-US";
  if (intraday && language === "zh") {
    const formatter = new Intl.DateTimeFormat(locale, {
      timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    return (time: number) => {
      const parts = formatter.formatToParts(new Date(time * 1000));
      const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
      return `${get("weekday")} ${get("year")}-${get("month")}-${get("day")}  ${get("hour")}:${get("minute")}`;
    };
  }
  return (time: number) => {
    const d = new Date(time * 1000);
    const parts = zonedTimeParts(d, timeZone, locale);
    if (language === "ko") {
      const date = `${parts.month} ${parts.day}일`;
      return intraday ? `${date}  ${parts.hour}:${parts.minute}` : `${parts.year}년 ${date}`;
    }
    if (intraday) {
      if (language === "zh-TW" || language === "ja") {
        return `${parts.month}月${parts.day}日  ${parts.hour}:${parts.minute}`;
      }
      if (language === "vi") {
        return `${parts.day} ${parts.month}  ${parts.hour}:${parts.minute}`;
      }
      return `${parts.day} ${parts.month}  ${parts.hour}:${parts.minute}`;
    }

    if (language === "zh" || language === "zh-TW" || language === "ja") {
      return `${parts.year}年${parts.month}月${parts.day}日`;
    }
    if (language === "vi") {
      return `${parts.day} ${parts.month}, ${parts.year}`;
    }
    return `${parts.day} ${parts.month} '${parts.year.slice(-2)}`;
  };
}

// Lightweight Charts formats its built-in time scale in UTC. Keep the axis in
// the same selected chart time zone as Go To and the floating crosshair label.
//
// Tick text follows TradingView's own axis contract, measured from
// cn.tradingview.com screenshots (weekly axis reads
// `month labels for May, July, September, November, then year 2023 and March …`, intraday/hourly axes show day numbers 24, 25, 26 … and an October label):
//
//   Year        -> `2023`     plain year, no localized suffix
//   Month -> localized month name (e.g. October in English)
//   DayOfMonth  -> `24`       plain day number, no localized suffix
//   Time        -> `17:40`
//
// The suffixes matter beyond looks: Lightweight Charts sizes its tick interval
// from the widest label, so localized year/day suffixes widen labels and spread ticks (and their
// vertical grid lines drawn at those ticks) further apart than TradingView's.
export function makeTickMarkFormatter(
  timeZone?: string,
  language: AppLanguage = "en",
): TickMarkFormatter {
  const defaultLocale = APP_LOCALES[language] || "en-US";
  const usesCjkMonthSuffix = language === "zh" || language === "zh-TW" || language === "ja";
  return (time, tickMarkType, locale) => {
    if (typeof time !== "number") return null;
    const effectiveLocale = locale || defaultLocale;
    const parts = zonedTimeParts(new Date(time * 1000), timeZone, effectiveLocale);
    switch (tickMarkType) {
      case 0: // TickMarkType.Year
        return parts.year;
      case 1: // TickMarkType.Month
        return usesCjkMonthSuffix ? `${parts.month}月` : parts.month;
      case 2: // TickMarkType.DayOfMonth
        return parts.day;
      case 4: // TickMarkType.TimeWithSeconds
        return `${parts.hour}:${parts.minute}:${parts.second}`;
      case 3: // TickMarkType.Time
      default:
        return `${parts.hour}:${parts.minute}`;
    }
  };
}
