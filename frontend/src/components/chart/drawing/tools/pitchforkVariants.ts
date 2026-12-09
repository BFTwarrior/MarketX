import type { DrawingTool } from "@/types";
import type { TranslationKey } from "@/i18n/localization";

export type PitchforkVariantTool =
  | "pitchfork"
  | "schiffPitchfork"
  | "modifiedSchiffPitchfork"
  | "insidePitchfork";

/** Official TradingView ordering of the four pitchfork geometry variants. */
export const PITCHFORK_VARIANT_OPTIONS: readonly {
  tool: PitchforkVariantTool;
  labelKey: TranslationKey;
}[] = [
  { tool: "pitchfork", labelKey: "drawingSettings.pitchforkOriginal" },
  { tool: "schiffPitchfork", labelKey: "drawingSettings.pitchforkSchiff" },
  { tool: "modifiedSchiffPitchfork", labelKey: "drawingSettings.pitchforkModifiedSchiff" },
  { tool: "insidePitchfork", labelKey: "drawingSettings.pitchforkInside" },
] as const;

export function isPitchforkTool(tool: DrawingTool): tool is PitchforkVariantTool {
  return (
    tool === "pitchfork" ||
    tool === "schiffPitchfork" ||
    tool === "modifiedSchiffPitchfork" ||
    tool === "insidePitchfork"
  );
}
