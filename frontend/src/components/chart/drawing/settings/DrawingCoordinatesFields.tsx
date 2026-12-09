import { useEffect, useState } from "react";
import { useAtomValue } from "jotai";
import { resolvedChartTimeZoneAtom, symbolAtom } from "@/store/chartStore";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { useI18n } from "@/hooks/useI18n";
import type { Candle, Point } from "../../../../types";
import {
  fromLocalDateTimeInput,
  nearestCandleIndex,
  timeAtCandleIndex,
  toLocalDateTimeInput,
  updateDrawingPoint,
} from "../coordinates/drawingCoordinates";
import { TvNumberBox } from "./TvNumberBox";

function ExactNumberField({
  label,
  value,
  onCommit,
  disabled = false,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) onCommit(parsed);
    else setDraft(String(value));
  };
  return (
    <input
      type="number"
      step="any"
      aria-label={label}
      value={draft}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(String(value));
          event.currentTarget.blur();
        }
      }}
      className="h-[34px] w-full min-w-0 rounded-[5px] border border-terminal-border-strong bg-terminal-raised px-2.5 text-[12px] text-ink-muted outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand disabled:cursor-default disabled:opacity-40"
    />
  );
}

export function DrawingCoordinatesFields({
  points,
  candles,
  labels,
  showPrice = true,
  showBarIndex = true,
  onChange,
  variant = "default",
}: {
  points: readonly Point[];
  candles: readonly Candle[];
  labels?: readonly string[];
  /** Calculated tools such as Regression Trend own their vertical values. */
  showPrice?: boolean;
  /** Horizontal lines span infinite bars, so TradingView omits bar index inputs. */
  showBarIndex?: boolean;
  onChange: (points: Point[]) => void;
  /**
   * `trendline` reproduces TradingView's object-settings coordinates tab: one
   * 50px row per point holding "#N (price, bar)" plus exactly two 100×34 fields
   * (price, bar index). TV has no Unix/date-time editors there, so the variant
   * drops them rather than inventing extra rows.
   *
   * `default` used to render a four-field grid (price / Unix time / date-time /
   * bar index) for every other tool. TradingView does not: its object-settings
   * coordinates tab is the same compact row for *all* drawing tools, so the
   * extra fields were invented UI rather than parity. `default` now renders the
   * TV row; `stacked` keeps the legacy grid for tools that genuinely need it.
   */
  variant?: "default" | "trendline" | "stacked";
}) {
  const { t } = useI18n();
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const symbol = useAtomValue(symbolAtom);
  const market = useMarketSymbol(symbol);
  const pricePrecision = market?.pricePrecision ?? 2;
  const patchPoint = (index: number, patch: Partial<Point>) =>
    onChange(updateDrawingPoint(points, index, patch));

  if (variant === "trendline" || variant === "default") {
    return (
      <div data-coordinate-editor data-coordinate-variant={variant}>
        {points.map((point, index) => {
          const barIndex = nearestCandleIndex(candles, point.time);
          const rowLabel = t("drawingSettings.coordinates.pointPriceBar", {
            index: String(index + 1),
          });
          return (
            <div
              key={index}
              className="flex h-[50px] items-center"
              role="group"
              aria-label={t("drawingSettings.coordinatesAria", { label: rowLabel })}
              data-coordinate-row
            >
              <span className="w-[126.8px] shrink-0 text-[14px] font-normal text-ink">
                {rowLabel}
              </span>
              <div className="flex items-center gap-2">
                {showPrice && (
                  <TvNumberBox
                    ariaLabel={t("drawingSettings.priceAria", { label: rowLabel })}
                    value={Number(point.price.toFixed(8))}
                    precision={pricePrecision}
                    step={1 / 10 ** pricePrecision}
                    onCommit={(price) => patchPoint(index, { price })}
                  />
                )}
                {showBarIndex && (
                  <TvNumberBox
                    ariaLabel={t("drawingSettings.barIndexLabel", { label: rowLabel })}
                    value={barIndex ?? 0}
                    disabled={barIndex == null}
                    onCommit={(nextIndex) => {
                      const time = timeAtCandleIndex(candles, nextIndex);
                      if (time != null) patchPoint(index, { time });
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5" data-coordinate-editor>
      {points.map((point, index) => {
        const title = labels?.[index] ?? t("drawingSettings.coordinates.point", { index: index + 1 });
        const barIndex = nearestCandleIndex(candles, point.time);
        return (
          <section key={index} aria-label={t("drawingSettings.coordinatesAria", { label: title })}>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
              {title}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {showPrice && (
                <label
                  className="grid min-w-0 grid-cols-1 gap-1 text-xs text-ink-faint"
                  data-coordinate-field
                >
                  <span>{t("drawingSettings.coordinates.price")}</span>
                  <ExactNumberField
                    label={t("drawingSettings.priceAria", { label: title })}
                    value={Number(point.price.toFixed(8))}
                    onCommit={(price) => patchPoint(index, { price })}
                  />
                </label>
              )}
              <label
                className="grid min-w-0 grid-cols-1 gap-1 text-xs text-ink-faint"
                data-coordinate-field
              >
                <span>{t("drawingSettings.coordinates.unixTime")}</span>
                <ExactNumberField
                  label={`${title} Unix time`}
                  value={point.time}
                  onCommit={(time) => patchPoint(index, { time: Math.round(time) })}
                />
              </label>
              <label
                className="grid min-w-0 grid-cols-1 gap-1 text-xs text-ink-faint"
                data-coordinate-field
              >
                <span>{t("drawingSettings.coordinates.dateTime")}</span>
                <input
                  type="datetime-local"
                  aria-label={`${title} date and time`}
                  value={toLocalDateTimeInput(point.time, timeZone)}
                  onChange={(event) => {
                    const time = fromLocalDateTimeInput(
                      event.target.value,
                      timeZone,
                    );
                    if (time != null) patchPoint(index, { time });
                  }}
                  className="h-[34px] min-w-0 w-full rounded-[5px] border border-terminal-border-strong bg-terminal-raised px-2 text-xs text-ink-muted outline-hidden focus:border-brand focus:ring-1 focus:ring-brand"
                />
              </label>
              <label
                className="grid min-w-0 grid-cols-1 gap-1 text-xs text-ink-faint"
                data-coordinate-field
              >
                <span>{t("drawingSettings.coordinates.barIndex")}</span>
                <ExactNumberField
                  label={t("drawingSettings.barIndexLabel", { label: title })}
                  value={barIndex ?? 0}
                  disabled={barIndex == null}
                  onCommit={(nextIndex) => {
                    const time = timeAtCandleIndex(candles, nextIndex);
                    if (time != null) patchPoint(index, { time });
                  }}
                />
              </label>
            </div>
          </section>
        );
      })}
    </div>
  );
}
