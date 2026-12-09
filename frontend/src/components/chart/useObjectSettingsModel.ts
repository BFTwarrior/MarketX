"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useI18n } from "@/hooks/useI18n";
import {
  LINE_STATS,
  type ChannelLevelConfig,
  type Drawing,
  type DrawingTemplate,
  type FibLevelConfig,
  type LineStat,
} from "@/types/drawing";
import type { DrawingSettingsSchema } from "@/components/chart/drawing/settings/drawingSettingsSchema";
import { DEFAULT_RANGE_STATS_BY_TOOL } from "./drawing/tools/plugins/lineStats";
import type { Candle } from "@/types";
import type { GannConfig, GannLevelConfig, GannRatioConfig } from "@/types/gann";
import { resolveRegressionTrendConfig } from "@/types/regressionTrend";
import { resolveVolumeProfileConfig } from "@/types/volumeProfile";
import {
  drawingCommandManager,
  PreviewedPropertyChangeCommand,
} from "@/components/chart/drawing/history/CommandManager";
import {
  buildDrawingSettingsCommit,
  buildDrawingSettingsRevert,
} from "@/components/chart/drawing/settings/drawingSettingsTransaction";
import {
  normalizedChannelLevels,
  normalizedFibLevels,
  normalizedGannConfig,
  type Tab,
} from "./objectSettingsModel";

/**
 * The object-settings dialog's model layer: the derived capability flags for the
 * selected tool, the whole `patch*` family, the transaction pair (`cancel` /
 * `ok`), and the localised option tables.
 *
 * Extracted from `ObjectSettingsDialog.tsx` (its lines 160-291). This is the part
 * that decides *what the dialog means* — which sections a tool has, how a field
 * write is expressed, how the edit is committed or reverted. The dialog body is
 * left with layout and the tab panels.
 *
 * Rule for future work: no JSX here. Everything returns as plain values so a tab
 * panel can take exactly what it needs.
 */


export type ObjectSettingsModel = {
  drawing: Drawing;
  settings: DrawingSettingsSchema;
  candles: readonly Candle[];
  timeframe: string;
  ui: { pop: string | null; setPop: Dispatch<SetStateAction<string | null>>; tab: Tab; setTab: (tab: Tab) => void };
  family: string | undefined;
  isFib: boolean;
  isText: boolean;
  isPlainText: boolean;
  isShape: boolean;
  isRect: boolean;
  isTrendline: boolean;
  hasPriceLabel: boolean;
  hasTimeLabel: boolean;
  isChannel: boolean;
  isGann: boolean;
  isRegression: boolean;
  isVolumeProfile: boolean;
  hasTextTab: boolean;
  regression: ReturnType<typeof resolveRegressionTrendConfig>;
  volumeProfile: ReturnType<typeof resolveVolumeProfileConfig>;
  gann: GannConfig | null;
  patch: (p: Partial<Drawing>) => void;
  patchGann: (p: Record<string, unknown>) => void;
  enabledLineStats: Set<LineStat>;
  toggleLineStat: (stat: LineStat, enabled: boolean) => void;
  cancel: () => void;
  ok: () => void;
  fibLevels: FibLevelConfig[];
  channelLevels: ChannelLevelConfig[];
  gannRatios: GannRatioConfig[];
  gannPriceLevels: GannLevelConfig[];
  gannTimeLevels: GannLevelConfig[];
  patchFibLevel: (idx: number, p: Partial<FibLevelConfig>) => void;
  addFibLevel: () => void;
  removeFibLevel: (idx: number) => void;
  patchChannelLevel: (idx: number, p: Partial<ChannelLevelConfig>) => void;
  patchGannRatio: (idx: number, p: Partial<GannRatioConfig>) => void;
  patchGannLevels: (axis: "priceLevels" | "timeLevels", idx: number, p: Partial<GannLevelConfig>) => void;
  onSaveTemplate: () => void;
  title: string;
  tabLabel: (id: Tab) => string;
  localizedExtendOpts: Array<{ value: "none" | "left" | "right" | "both"; label: string }>;
  localizedFibLevelModes: Array<{ value: "values" | "percent"; label: string }>;
  familyTemplates: DrawingTemplate[];
  applyTemplate: (payload: { id: string; template: DrawingTemplate }) => void;
  deleteTemplate: (payload: { name: string; family: DrawingTemplate["family"] }) => void;
};

export function useObjectSettingsModel(args: {
  drawing: Drawing | null;
  settings: DrawingSettingsSchema | null;
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
  setEditing: (id: string | null) => void;
  saveToolDefaults: (drawing: Drawing) => void;
  templates: readonly DrawingTemplate[];
  applyTemplate: (payload: { id: string; template: DrawingTemplate }) => void;
  deleteTemplate: (payload: { name: string; family: DrawingTemplate["family"] }) => void;
  snapshot: MutableRefObject<Drawing | null>;
  setPop: Dispatch<SetStateAction<string | null>>;
  setTplOpen: Dispatch<SetStateAction<boolean>>;
  setTemplateDialogOpen: Dispatch<SetStateAction<boolean>>;
  cancelRef: MutableRefObject<() => void>;
  candles: readonly Candle[];
  timeframe: string;
  pop: string | null;
  tab: Tab;
  setTab: (tab: Tab) => void;
}): ObjectSettingsModel {
  const {
    drawing, settings, updateDrawing, setEditing, saveToolDefaults,
    templates, applyTemplate, deleteTemplate,
    snapshot, setPop, setTplOpen, setTemplateDialogOpen, cancelRef,
    candles, timeframe, pop, tab, setTab,
  } = args;
  const { t, drawingToolName } = useI18n();

  // The dialog calls this hook unconditionally (hooks must run in a stable
  // order) and only reads the result after its own early return, so `drawing`
  // and `settings` are guaranteed non-null here in practice. The guard keeps
  // the hook honest for the one render where the atom is momentarily empty.
  if (!drawing || !settings) {
    return EMPTY_MODEL;
  }

  const family = settings.templateFamily;
  const isFib = settings.profile === "fib";
  const isText = settings.profile === "text";
  const isPlainText = settings.profile === "text";
  const isShape = settings.profile === "shape";
  const isRect = settings.hasFeature("middle-line");
  const isTrendline = settings.hasFeature("trendline-parity");
  const hasPriceLabel = settings.hasFeature("price-label");
  const hasTimeLabel = settings.hasFeature("time-label");
  const isChannel = settings.hasFeature("channel-levels");
  const isGann = settings.hasFeature("gann") && !!settings.gannFamily;
  const isRegression = settings.hasFeature("regression-inputs");
  const isVolumeProfile = settings.hasFeature("volume-profile-inputs");
  const hasTextTab = settings.tabs.includes("text");
  const regression = resolveRegressionTrendConfig(drawing);
  const volumeProfile = resolveVolumeProfileConfig(drawing);
  const gann = isGann && settings.gannFamily
    ? normalizedGannConfig(drawing, settings.gannFamily)
    : null;

  const patch = (p: Partial<Drawing>) =>
    updateDrawing({ id: drawing.id, patch: p });
  const patchGann = (p: Record<string, unknown>) => {
    if (!gann) return;
    patch({ gann: { ...gann, ...p } as GannConfig });
  };
  const rangeDefaults = DEFAULT_RANGE_STATS_BY_TOOL[drawing.tool as keyof typeof DEFAULT_RANGE_STATS_BY_TOOL];
  const enabledLineStats = new Set<LineStat>(
    drawing.lineStats ?? (
      drawing.showStats === false ? [] :
        rangeDefaults ?? (drawing.showStats ? ["priceRange", "percentChange"] : [])
    ),
  );
  const toggleLineStat = (stat: LineStat, enabled: boolean) => {
    const next = new Set(enabledLineStats);
    if (enabled) next.add(stat);
    else next.delete(stat);
    patch({ lineStats: LINE_STATS.map((item) => item.id).filter((id) => next.has(id)), showStats: undefined });
  };

  const cancel = () => {
    const snap = snapshot.current;
    if (snap && snap.id === drawing.id) {
      // Full revert: cover every key in either the current or the snapshot
      // object so fields ADDED during editing (e.g. bold) are cleared too —
      // a plain `{...d, ...snap}` merge would keep them (JSON drops undefined).
      updateDrawing({ id: drawing.id, patch: buildDrawingSettingsRevert(drawing, snap) });
    }
    setEditing(null);
  };
  const ok = () => {
    const snap = snapshot.current;
    if (snap && snap.id === drawing.id) {
      const change = buildDrawingSettingsCommit(drawing, snap);
      if (change) {
        drawingCommandManager.execute(new PreviewedPropertyChangeCommand(
          updateDrawing,
          drawing.id,
          change.after,
          change.before,
        ));
      }
    }
    saveToolDefaults(drawing);
    setEditing(null);
  };
  cancelRef.current = cancel;

  const fibLevels = normalizedFibLevels(drawing);
  const channelLevels = normalizedChannelLevels(drawing);
  const gannRatios = gann?.family === "fan" ? gann.ratios : [];
  const gannPriceLevels = gann && gann.family !== "fan" ? gann.priceLevels : [];
  const gannTimeLevels = gann && gann.family !== "fan" ? gann.timeLevels : [];
  const patchFibLevel = (idx: number, p: Partial<FibLevelConfig>) => {
    const next = normalizedFibLevels(drawing);
    if (!next[idx]) return;
    next[idx] = { ...next[idx], ...p };
    patch({ fibLevels: next });
  };
  const addFibLevel = () => {
    const next = normalizedFibLevels(drawing);
    const last = next[next.length - 1];
    const value = Math.round(
      ((last?.value ?? 1) + ((last?.value ?? 1) < 1 ? 0.236 : 0.618)) * 1000,
    ) / 1000;
    next.push({
      value,
      enabled: true,
      color: last?.color ?? drawing.color,
    });
    patch({ fibLevels: next });
  };
  const removeFibLevel = (idx: number) => {
    const next = normalizedFibLevels(drawing);
    if (next.length <= 1 || !next[idx]) return;
    next.splice(idx, 1);
    patch({ fibLevels: next });
  };
  const patchChannelLevel = (idx: number, p: Partial<ChannelLevelConfig>) => {
    const next = normalizedChannelLevels(drawing);
    if (!next[idx]) return;
    next[idx] = { ...next[idx], ...p };
    patch({ channelLevels: next });
  };
  const patchGannRatio = (idx: number, p: Partial<GannRatioConfig>) => {
    if (!gann || gann.family !== "fan" || !gann.ratios[idx]) return;
    const ratios = gann.ratios.map((item, itemIndex) =>
      itemIndex === idx ? { ...item, ...p } : { ...item },
    );
    patchGann({ ratios, preset: "custom" });
  };
  const patchGannLevels = (axis: "priceLevels" | "timeLevels", idx: number, p: Partial<GannLevelConfig>) => {
    if (!gann || gann.family === "fan") return;
    const source = axis === "priceLevels" ? gann.priceLevels : gann.timeLevels;
    if (!source[idx]) return;
    const levels = source.map((item, itemIndex) =>
      itemIndex === idx ? { ...item, ...p } : { ...item },
    );
    patchGann({ [axis]: levels, preset: "custom" });
  };

  const onSaveTemplate = () => {
    setTplOpen(false);
    setPop(null);
    setTemplateDialogOpen(true);
  };
  const title = drawingToolName(drawing.tool, settings.title);
  const tabLabel = (id: Tab) => {
    switch (id) {
      case "inputs":
        return t("drawingSettings.tab.inputs");
      case "style":
        return t("drawingSettings.tab.style");
      case "text":
        return t("drawingSettings.tab.text");
      case "coordinates":
        return t("drawingSettings.tab.coordinates");
      case "visibility":
        return t("drawingSettings.tab.visibility");
      default:
        return id;
    }
  };
  const localizedExtendOpts = [
    { value: "none" as const, label: t("drawingSettings.extend.none") },
    { value: "left" as const, label: t("drawingSettings.extend.left") },
    { value: "right" as const, label: t("drawingSettings.extend.right") },
    { value: "both" as const, label: t("drawingSettings.extend.both") },
  ];
  const localizedFibLevelModes = [
    { value: "values" as const, label: t("drawingSettings.values") },
    { value: "percent" as const, label: t("drawingSettings.percents") },
  ];
  const familyTemplates = templates.filter((t) => t.family === family);

  return {
    drawing,
    settings,
    candles,
    timeframe,
    ui: { pop, setPop, tab, setTab },
    family, isFib, isText, isPlainText, isShape, isRect, isTrendline,
    hasPriceLabel, hasTimeLabel, isChannel, isGann, isRegression,
    isVolumeProfile, hasTextTab, regression, volumeProfile, gann,
    patch, patchGann, enabledLineStats, toggleLineStat, cancel, ok,
    fibLevels, channelLevels, gannRatios, gannPriceLevels, gannTimeLevels,
    patchFibLevel, addFibLevel, removeFibLevel, patchChannelLevel, patchGannRatio, patchGannLevels,
    onSaveTemplate, title, tabLabel, localizedExtendOpts,
    localizedFibLevelModes, familyTemplates, applyTemplate, deleteTemplate,
  };
}


/** Placeholder used only on the render where no drawing is selected. */
const EMPTY_MODEL: ObjectSettingsModel = {
  drawing: null as unknown as Drawing,
  settings: null as unknown as DrawingSettingsSchema,
  candles: [],
  timeframe: "",
  ui: { pop: null, setPop: () => {}, tab: "style" as Tab, setTab: () => {} },
  family: undefined,
  isFib: false, isText: false, isPlainText: false, isShape: false,
  isRect: false, isTrendline: false, hasPriceLabel: false, hasTimeLabel: false,
  isChannel: false, isGann: false, isRegression: false, isVolumeProfile: false,
  hasTextTab: false,
  regression: {} as ReturnType<typeof resolveRegressionTrendConfig>,
  volumeProfile: {} as ReturnType<typeof resolveVolumeProfileConfig>,
  gann: null,
  patch: () => {}, patchGann: () => {},
  enabledLineStats: new Set(), toggleLineStat: () => {},
  cancel: () => {}, ok: () => {},
  fibLevels: [], channelLevels: [], gannRatios: [],
  gannPriceLevels: [], gannTimeLevels: [],
  patchFibLevel: () => {}, addFibLevel: () => {}, removeFibLevel: () => {},
  patchChannelLevel: () => {},
  patchGannRatio: () => {}, patchGannLevels: () => {},
  onSaveTemplate: () => {}, title: "", tabLabel: (id) => id,
  localizedExtendOpts: [], localizedFibLevelModes: [], familyTemplates: [],
  applyTemplate: () => {}, deleteTemplate: () => {},
};
