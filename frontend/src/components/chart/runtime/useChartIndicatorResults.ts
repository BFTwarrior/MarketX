"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  computeIndicator,
  ensureIndicatorRuntimeResult,
  retainIndicatorRuntimeScopes,
  subscribeIndicatorRuntimeCache,
} from "@/services/indicatorRuntimeCache";
import { computeCachedIndicator } from "@/services/indicatorComputationCache";
import { indicatorResultValueText } from "@/services/indicatorStyle";
import {
  resolveIndicatorRuntimeScopeSnapshot,
} from "@/services/indicatorRuntimePolicy";
import type { IndicatorMagnetPoint } from "../drawing/interaction/OhlcMagnetSnap";
import type { ChartIndicatorsOptions } from "./useChartIndicators";

function useChartIndicatorSelection(options: ChartIndicatorsOptions) {
  const { indicators, indicatorRuntimeContext, candles } = options;
  const [pineRuntimeVersion, setPineRuntimeVersion] = useState(0);

  const overlayIndicators = useMemo(
    () => indicators.filter((indicator) => indicator.visible !== false && !indicator.separatePane),
    [indicators],
  );
  const paneIndicators = useMemo(
    () => indicators.filter((indicator) => indicator.separatePane),
    [indicators],
  );
  const visiblePaneIndicators = useMemo(
    () => paneIndicators.filter((indicator) => indicator.visible !== false),
    [paneIndicators],
  );
  const paneLayoutSignature = useMemo(
    () => paneIndicators.map((item) => item.id).join("|"),
    [paneIndicators],
  );
  const overlayLegendIndicators = useMemo(
    () => indicators.filter((indicator) => !indicator.separatePane),
    [indicators],
  );

  const activeIndicatorRuntimeScopeSnapshotRef = useRef<
    ReturnType<typeof resolveIndicatorRuntimeScopeSnapshot> | undefined
  >(undefined);
  const activeIndicatorRuntimeScopeSnapshot = resolveIndicatorRuntimeScopeSnapshot(
    [...overlayIndicators, ...visiblePaneIndicators],
    indicatorRuntimeContext,
    activeIndicatorRuntimeScopeSnapshotRef.current,
  );
  activeIndicatorRuntimeScopeSnapshotRef.current = activeIndicatorRuntimeScopeSnapshot;
  const activeIndicatorRuntimeScopes = activeIndicatorRuntimeScopeSnapshot.scopes;
  useEffect(
    () => retainIndicatorRuntimeScopes(activeIndicatorRuntimeScopes),
    [activeIndicatorRuntimeScopes],
  );
  useEffect(() => {
    const onRuntimeUpdate = (scope?: string) => {
      if (
        scope == null ||
        activeIndicatorRuntimeScopeSnapshotRef.current?.scopes.has(scope)
      ) {
        setPineRuntimeVersion((value) => value + 1);
      }
    };
    return subscribeIndicatorRuntimeCache(onRuntimeUpdate);
  }, []);

  useEffect(() => {
    [...overlayIndicators, ...visiblePaneIndicators].forEach((config) => {
      ensureIndicatorRuntimeResult(config, candles, indicatorRuntimeContext);
    });
  }, [
    overlayIndicators,
    visiblePaneIndicators,
    candles,
    indicatorRuntimeContext,
    pineRuntimeVersion,
  ]);

  return {
    overlayIndicators,
    paneIndicators,
    visiblePaneIndicators,
    overlayLegendIndicators,
    paneLayoutSignature,
    pineRuntimeVersion,
  };
}

export function useChartIndicatorResults(
  options: ChartIndicatorsOptions,
) {
  const selection = useChartIndicatorSelection(options);
  const {
    candles,
    indicatorRuntimeContext,
    derivedDataEnabled,
    crosshairTime,
    symbolPrecision,
  } = options;
  const {
    overlayIndicators,
    paneIndicators,
    visiblePaneIndicators,
    overlayLegendIndicators,
    paneLayoutSignature,
    pineRuntimeVersion,
  } = selection;

  const overlayResults = useMemo(() => {
    void pineRuntimeVersion;
    return overlayIndicators.map((config) => ({
      cfg: config,
      result: derivedDataEnabled
        ? computeCachedIndicator(config, candles, indicatorRuntimeContext, pineRuntimeVersion)
        : computeIndicator(config, candles, indicatorRuntimeContext),
    }));
  }, [overlayIndicators, candles, indicatorRuntimeContext, derivedDataEnabled, pineRuntimeVersion]);
  const paneResults = useMemo(() => {
    void pineRuntimeVersion;
    return visiblePaneIndicators.map((config) => ({
      cfg: config,
      result: derivedDataEnabled
        ? computeCachedIndicator(config, candles, indicatorRuntimeContext, pineRuntimeVersion)
        : computeIndicator(config, candles, indicatorRuntimeContext),
    }));
  }, [visiblePaneIndicators, candles, indicatorRuntimeContext, derivedDataEnabled, pineRuntimeVersion]);
  const chartIndicatorResults = useMemo(
    () => [...overlayResults, ...paneResults],
    [overlayResults, paneResults],
  );
  const indicatorMagnetPoints = useMemo<IndicatorMagnetPoint[]>(
    () =>
      overlayResults.flatMap(({ cfg, result }) =>
        result.series.flatMap((series) =>
          series.data.flatMap((point) =>
            Number.isFinite(point.time) &&
            Number.isFinite(point.value) &&
            (indicatorRuntimeContext.replayCutoff == null ||
              point.time <= indicatorRuntimeContext.replayCutoff)
              ? [
                  {
                    time: point.time,
                    value: point.value,
                    sourceId: cfg.id,
                    seriesKey: series.key,
                  },
                ]
              : [],
          ),
        ),
      ),
    [indicatorRuntimeContext.replayCutoff, overlayResults],
  );
  const overlayLegendValueText = useMemo(
    () =>
      Object.fromEntries(
        overlayResults.map(({ cfg, result }) => [
          cfg.id,
          indicatorResultValueText(result, crosshairTime, symbolPrecision),
        ]),
      ),
    [crosshairTime, overlayResults, symbolPrecision],
  );
  const paneLegendValueText = useMemo(
    () =>
      Object.fromEntries(
        paneResults.map(({ cfg, result }) => [
          cfg.id,
          indicatorResultValueText(result, crosshairTime, symbolPrecision),
        ]),
      ),
    [crosshairTime, paneResults, symbolPrecision],
  );

  return {
    overlayIndicators,
    paneIndicators,
    overlayLegendIndicators,
    overlayResults,
    paneResults,
    chartIndicatorResults,
    indicatorMagnetPoints,
    overlayLegendValueText,
    paneLegendValueText,
    paneLayoutSignature,
    pineRuntimeVersion,
  };
}

export type ChartIndicatorResults = ReturnType<typeof useChartIndicatorResults>;
