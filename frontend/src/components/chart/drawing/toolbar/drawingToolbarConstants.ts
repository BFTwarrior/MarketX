/**
 * Constants shared by the floating drawing toolbar and the modules it is split
 * into. Every value is moved verbatim from DrawingSettingsToolbar.tsx: these
 * strings and numbers are visual contract, so do not reorder or recompute them.
 */
import { LINE_WIDTH_OPTIONS, type LineStyle } from "@/types/drawing";
import type { TranslationKey } from "@/i18n/localization";
import { DRAWING_FONT_SIZES } from "../../drawingFontSizes";
import type { DrawingIntervalVisibilityPreset } from "../visibility/drawingIntervalVisibility";

// One shared ladder for every line-width entry point (see MiniLineControls).
export const DRAWING_TOOLBAR_WIDTHS = LINE_WIDTH_OPTIONS;

export const DRAWING_TOOLBAR_FONT_SIZES = DRAWING_FONT_SIZES;

/** Line-style options; the row label comes from the locale packs. */
export const DRAWING_TOOLBAR_LINE_STYLES: {
  value: LineStyle;
  labelKey: TranslationKey;
  dash: string;
}[] = [
  { value: "solid", labelKey: "drawingToolbar.styleSolid", dash: "" },
  { value: "dashed", labelKey: "drawingToolbar.styleDashed", dash: "6 4" },
  { value: "dotted", labelKey: "drawingToolbar.styleDotted", dash: "2 4" },
];

/**
 * Interval-visibility presets rendered by the toolbar's "more" submenu.
 * The preset catalog itself stays language-neutral; the label is resolved from
 * the message catalogue so every shipped language reads in its own script.
 */
export const DRAWING_TOOLBAR_INTERVAL_PRESET_KEYS: Record<
  DrawingIntervalVisibilityPreset,
  TranslationKey
> = {
  all: "drawingToolbar.intervals.all",
  current: "drawingToolbar.intervals.current",
  "current-and-above": "drawingToolbar.intervals.currentAndAbove",
  "current-and-below": "drawingToolbar.intervals.currentAndBelow",
};

/** Which toolbar menu is open; `null` means none. */
export type DrawingToolbarMenu =
  | "lineColor"
  | "textColor"
  | "fill"
  | "width"
  | "style"
  | "fontSize"
  | "templates"
  | "more"
  | null;

/** TradingView floating-toolbar button metrics: 38×38, no padding, 0 radius. */
export const DRAWING_TOOLBAR_BUTTON_CLASS =
  "flex h-[38px] shrink-0 items-center justify-center text-ink transition-colors hover:bg-toolbar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70 disabled:opacity-40";
