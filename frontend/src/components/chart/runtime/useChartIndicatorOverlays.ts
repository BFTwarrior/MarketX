"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import type { IndicatorConfig, IndicatorDashboard, IndicatorResult } from "@/types";
import { paneLegendTopsEqual, resolvePaneLegendTops } from "../paneLegendLayout";
import type { ProjectedIndicatorLabel } from "../priceChartModel";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

interface OverlayResultEntry {
  cfg: IndicatorConfig;
  result: IndicatorResult;
}

interface UseChartIndicatorOverlaysOptions {
  rt: ChartRuntimeRefs;
  ready: boolean;
  version: number;
  replayCutoff?: number | null;
  paneIndicators: IndicatorConfig[];
  paneLayoutSignature: string;
  overlayResults: OverlayResultEntry[];
  updateIndicator: (arg: { id: string; patch: Partial<IndicatorConfig> }) => void;
  setEditingIndicator: (id: string) => void;
  loadPineScript: (scriptId: string) => void;
  setPineEditorScriptId: (id: string | null) => void;
  setPineEditorTitle: (title: string) => void;
  setPineEditorSource: (source: string) => void;
  showRightPanelTab: (tab: "pine") => void;
}

type PaneLegendLayout = { signature: string; tops: Record<string, number> };

function usePaneLegendLayout(
  rt: ChartRuntimeRefs,
  ready: boolean,
  paneIndicators: IndicatorConfig[],
  paneLayoutSignature: string,
  setPaneLegendLayout: Dispatch<SetStateAction<PaneLegendLayout>>,
) {
  useEffect(() => {
    const chart = rt.chart.current;
    const container = rt.container.current;
    if (!chart || !container || !ready || paneIndicators.length === 0) {
      setPaneLegendLayout((current) =>
        current.signature === paneLayoutSignature && Object.keys(current.tops).length === 0
          ? current
          : { signature: paneLayoutSignature, tops: {} },
      );
      return;
    }

    let disposed = false;
    let measurementFrame: number | null = null;
    const measure = () => {
      measurementFrame = null;
      if (disposed) return;
      const chartRect = container.getBoundingClientRect();
      const panes = chart.panes();
      const tops = resolvePaneLegendTops(
        { top: chartRect.top, height: chartRect.height },
        paneIndicators.flatMap((indicator, index) => {
          const paneElement = panes[index + 1]?.getHTMLElement();
          if (!paneElement) return [];
          const rect = paneElement.getBoundingClientRect();
          return [{ id: indicator.id, rect: { top: rect.top, height: rect.height } }];
        }),
      );
      setPaneLegendLayout((current) =>
        current.signature === paneLayoutSignature && paneLegendTopsEqual(current.tops, tops)
          ? current
          : { signature: paneLayoutSignature, tops },
      );
    };
    const scheduleMeasurement = () => {
      if (disposed || measurementFrame != null) return;
      measurementFrame = requestAnimationFrame(measure);
    };

    const paneElements = chart
      .panes()
      .slice(1)
      .map((pane) => pane.getHTMLElement())
      .filter((element): element is HTMLElement => element != null);
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(scheduleMeasurement);
    observer?.observe(container);
    paneElements.forEach((element) => observer?.observe(element));
    window.addEventListener("resize", scheduleMeasurement);
    scheduleMeasurement();

    return () => {
      disposed = true;
      if (measurementFrame != null) cancelAnimationFrame(measurementFrame);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleMeasurement);
    };
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneIndicators, paneLayoutSignature, ready]);
}

function useIndicatorOverlayProjection(
  rt: ChartRuntimeRefs,
  ready: boolean,
  version: number,
  replayCutoff: number | null | undefined,
  overlayResults: OverlayResultEntry[],
  setIndicatorLabels: Dispatch<SetStateAction<ProjectedIndicatorLabel[]>>,
  setIndicatorDashboards: Dispatch<SetStateAction<IndicatorDashboard[]>>,
) {
  useEffect(() => {
    const chart = rt.chart.current;
    const series = rt.candleSeries.current;
    const container = rt.container.current;
    if (!chart || !series || !container || !ready) {
      setIndicatorLabels([]);
      setIndicatorDashboards([]);
      return;
    }

    const frame = requestAnimationFrame(() => {
      const width = container.clientWidth;
      const labels = overlayResults
        .flatMap(({ result }) => result.labels ?? [])
        .filter((label) =>
          label.time == null || replayCutoff == null || label.time <= replayCutoff,
        );
      const dashboards = overlayResults.flatMap(({ result }) => (result.dashboard ? [result.dashboard] : []));
      const rightReserve = dashboards.length > 0 ? 238 : 96;
      setIndicatorLabels(
        labels.flatMap((label) => {
          const y = series.priceToCoordinate(label.price);
          if (y == null) return [];
          const x = label.time == null ? width - 220 : chart.timeScale().timeToCoordinate(label.time as UTCTimestamp);
          if (x == null || x < -80 || x > width + 80) return [];
          return [{
            key: label.key,
            text: label.text,
            color: label.color,
            backgroundColor: label.backgroundColor,
            style: label.style,
            tooltip: label.tooltip,
            x: Math.min(width - rightReserve, Math.max(4, x + 8)),
            y,
          }];
        }),
      );
      setIndicatorDashboards(dashboards);
    });

    return () => cancelAnimationFrame(frame);
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayCutoff, overlayResults, ready, version]);
}

export function useChartIndicatorOverlays(options: UseChartIndicatorOverlaysOptions) {
  const {
    rt,
    ready,
    version,
    replayCutoff,
    paneIndicators,
    paneLayoutSignature,
    overlayResults,
    updateIndicator,
    setEditingIndicator,
    loadPineScript,
    setPineEditorScriptId,
    setPineEditorTitle,
    setPineEditorSource,
    showRightPanelTab,
  } = options;
  const [paneLegendLayout, setPaneLegendLayout] = useState<PaneLegendLayout>({ signature: "", tops: {} });
  const [indicatorLabels, setIndicatorLabels] = useState<ProjectedIndicatorLabel[]>([]);
  const [indicatorDashboards, setIndicatorDashboards] = useState<IndicatorDashboard[]>([]);

  usePaneLegendLayout(rt, ready, paneIndicators, paneLayoutSignature, setPaneLegendLayout);
  useIndicatorOverlayProjection(
    rt,
    ready,
    version,
    replayCutoff,
    overlayResults,
    setIndicatorLabels,
    setIndicatorDashboards,
  );

  const toggleIndicatorVisibility = (indicator: IndicatorConfig) => {
    updateIndicator({ id: indicator.id, patch: { visible: indicator.visible === false } });
  };
  const openIndicatorSettings = (indicator: IndicatorConfig) => setEditingIndicator(indicator.id);
  const openIndicatorSource = (indicator: IndicatorConfig) => {
    if (!indicator.sourceCode) return;
    if (indicator.scriptId) {
      loadPineScript(indicator.scriptId);
    } else {
      setPineEditorScriptId(null);
      setPineEditorTitle(indicator.name ?? "Custom script");
      setPineEditorSource(indicator.sourceCode);
    }
    showRightPanelTab("pine");
  };

  return {
    paneLegendLayout,
    indicatorLabels,
    indicatorDashboards,
    toggleIndicatorVisibility,
    openIndicatorSettings,
    openIndicatorSource,
  };
}
