import { cleanup, renderHook } from "@testing-library/react";
import { LineStyle, type ChartOptions, type DeepPartial } from "lightweight-charts";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_CHART_SETTINGS } from "@/store/chartSettingsModel";
import { NativePriceAxis } from "../nativePriceAxis";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import { useChartPresentation, type ChartPresentationOptions } from "./useChartPresentation";

afterEach(cleanup);

function mountPresentation() {
  // Lightweight Charts merges partial updates, including per-direction grid options.
  const grid: Required<DeepPartial<ChartOptions["grid"]>> = { vertLines: {}, horzLines: {} };
  const primitives: unknown[] = [];
  const offsets: number[] = [];
  const chart = {
    priceScale: () => ({ applyOptions: vi.fn() }),
    applyOptions(options: DeepPartial<ChartOptions>) {
      if (options.timeScale?.rightOffset !== undefined) offsets.push(options.timeScale.rightOffset);
      Object.assign(grid.vertLines, options.grid?.vertLines);
      Object.assign(grid.horzLines, options.grid?.horzLines);
    },
  };
  const series = { applyOptions: vi.fn(), attachPrimitive: (view: unknown) => primitives.push(view) };
  const runtime = {
    chart: { current: chart },
    candleSeries: { current: series },
    appliedTimeframe: { current: null },
  } as unknown as ChartRuntimeRefs;
  const options: ChartPresentationOptions = {
    theme: "light", gridVisible: true, chartSettings: DEFAULT_CHART_SETTINGS,
    precision: 2, ready: true, registerAsMain: false, timeframe: "15m",
    appLanguage: "en", activeDrawingTool: "crosshair", timeLockActive: false,
  };
  const { rerender } = renderHook(
    (props) => useChartPresentation(runtime, props), { initialProps: options },
  );
  return { grid, primitives, offsets, options, rerender };
}

it("uses the time scale's own grid marks without a second bar-index grid", () => {
  const { grid, primitives } = mountPresentation();
  expect(grid.vertLines).toMatchObject({ visible: true, style: LineStyle.SparseDotted });
  expect(grid.horzLines?.visible).toBe(false);
  expect(primitives).toEqual([expect.any(NativePriceAxis)]);
});

it("preserves vertical grid visibility and styling across presentation updates", () => {
  const { grid, options, rerender } = mountPresentation();
  rerender({ ...options, gridVisible: false });
  expect(grid.vertLines?.visible).toBe(false);
  const appearance = { ...options.chartSettings.appearance, vertGridVisible: false };
  rerender({ ...options, chartSettings: { ...options.chartSettings, appearance } });
  expect(grid.vertLines?.visible).toBe(false);

  for (const [style, expected] of [["solid", LineStyle.Solid], ["dashed", LineStyle.Dashed]] as const) {
    rerender({
      ...options, theme: "dark", timeframe: "1H",
      chartSettings: {
        ...options.chartSettings,
        appearance: {
          ...appearance, vertGridVisible: true, vertGridStyle: style,
          vertGridColor: "#102030", vertGridOpacity: 0.5,
        },
      },
    });
    expect(grid.vertLines).toMatchObject({ visible: true, style: expected, color: "rgba(16, 32, 48, 0.5)" });
  }
});

it("does not reset a panned time axis on a zone change, but applies edited margins", () => {
  const { offsets, options, rerender } = mountPresentation();
  const { chartSettings } = options;
  const margin = chartSettings.appearance.marginRight;
  rerender({ ...options, timeZone: "UTC" });
  rerender({ ...options, timeZone: "Asia/Shanghai" });
  expect(offsets).toEqual([margin]);
  const appearance = { ...chartSettings.appearance, marginRight: margin + 1 };
  rerender({ ...options, chartSettings: { ...chartSettings, appearance } });
  expect(offsets).toEqual([margin, margin + 1]);
});
