import type {
  IndicatorResult,
  IndicatorStyleValues,
} from "@/types";

export const STYLE_OUTPUT_PRECISION_KEY = "__output.precision";
export const STYLE_LABELS_ON_PRICE_SCALE_KEY = "__output.labelsOnPriceScale";
export const STYLE_VALUES_IN_STATUS_LINE_KEY = "__output.valuesInStatusLine";
export const STYLE_INPUTS_IN_STATUS_LINE_KEY = "__input.inputsInStatusLine";

export function commonStyleDefaults(): IndicatorStyleValues {
  return {
    [STYLE_OUTPUT_PRECISION_KEY]: "default",
    [STYLE_LABELS_ON_PRICE_SCALE_KEY]: true,
    [STYLE_VALUES_IN_STATUS_LINE_KEY]: true,
    [STYLE_INPUTS_IN_STATUS_LINE_KEY]: true,
  };
}

export function styleBool(
  values: IndicatorStyleValues | undefined,
  key: string,
  fallback: boolean,
): boolean {
  const value = values?.[key];
  if (value === undefined) return fallback;
  return value === true || value === "true";
}

export function valuesInStatusLine(values: IndicatorStyleValues | undefined): boolean {
  return styleBool(values, STYLE_VALUES_IN_STATUS_LINE_KEY, true);
}

export function inputsInStatusLine(values: IndicatorStyleValues | undefined): boolean {
  return styleBool(values, STYLE_INPUTS_IN_STATUS_LINE_KEY, true);
}

function formatLegendValue(value: number, precision = 2): string {
  const safePrecision = Math.max(0, Math.min(8, Math.round(precision)));
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(safePrecision).replace(/\.?0+$/, "");
}

function pointAtOrLatest(
  points: readonly { time: number; value: number }[],
  crosshairTime?: number | null,
) {
  if (crosshairTime != null && Number.isFinite(crosshairTime)) {
    let candidate: { time: number; value: number } | undefined;
    for (const point of points) {
      if (!Number.isFinite(point.value)) continue;
      if (point.time === crosshairTime) return point;
      if (point.time < crosshairTime) candidate = point;
      else break;
    }
    if (candidate) return candidate;
  }
  return [...points].reverse().find((item) => Number.isFinite(item.value));
}

export function indicatorResultValueText(
  result: IndicatorResult,
  crosshairTime?: number | null,
  defaultPrecision?: number,
): string {
  const values = result.series
    .filter((series) => series.type !== "baselineFill" && series.type !== "bandFill")
    .filter((series) => series.statusLineVisible !== false)
    .filter((series) => {
      const first = series.data.find((item) => Number.isFinite(item.value));
      if (!first) return false;
      return series.data.some((item) => Math.abs(item.value - first.value) > 1e-9);
    })
    .flatMap((series) => {
      const point = pointAtOrLatest(series.data, crosshairTime);
      if (!point) return [];
      const precision = series.precision ?? defaultPrecision ?? 2;
      return [formatLegendValue(point.value, precision)];
    });
  return values.join(" ");
}
