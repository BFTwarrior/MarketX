"use client";

import { useSyncExternalStore } from "react";
import { drawingCommandManager } from "@/components/chart/drawing/history/CommandManager";
import { useI18n } from "@/hooks/useI18n";
import { ToolbarButton } from "./ToolbarButton";

const subscribe = (listener: () => void) =>
  drawingCommandManager.subscribe(listener);
const getCanUndo = () => drawingCommandManager.canUndo;
const getCanRedo = () => drawingCommandManager.canRedo;

/**
 * Undo/redo glyphs and metrics copied verbatim from TradingView's own toolbar
 * (captured from cn.tradingview.com on 2026-11-23). Measured on TV:
 *
 *   button   38x38, transparent background, border-radius 0
 *   glyph    28x28 viewBox "0 0 28 28", one `currentColor` fill path
 *   spacing  the pair sits edge to edge (x 543 -> 581, exactly 38px apart)
 *   colour   rgb(0, 0, 0) in the light theme
 *   disabled opacity 0.5, no hover layer
 *   label    localized from the project message catalogue
 */
const TV_GLYPH_VIEW_BOX = "0 0 28 28";
const TV_UNDO_PATH =
  "M8.707 13l2.647 2.646-.707.708L6.792 12.5l3.853-3.854.708.708L8.707 12H14.5a5.5 5.5 0 0 1 5.5 5.5V19h-1v-1.5a4.5 4.5 0 0 0-4.5-4.5H8.707z";
const TV_REDO_PATH =
  "M18.293 13l-2.647 2.646.707.708 3.854-3.854-3.854-3.854-.707.708L18.293 12H12.5A5.5 5.5 0 0 0 7 17.5V19h1v-1.5a4.5 4.5 0 0 1 4.5-4.5h5.793z";

const GLYPH_STYLE = { width: 28, height: 28 } as const;

export function DrawingHistoryControls() {
  const { t } = useI18n();
  const canUndo = useSyncExternalStore(subscribe, getCanUndo, getCanUndo);
  const canRedo = useSyncExternalStore(subscribe, getCanRedo, getCanRedo);

  return (
    <div className="flex h-[38px] shrink-0 items-center" data-drawing-history-controls>
      <ToolbarButton
        size="icon"
        aria-label={t("toolbar.undo")}
        title={t("toolbar.undoShortcut")}
        tooltip={t("toolbar.undoShortcut")}
        disabled={!canUndo}
        dimWhenDisabled
        onClick={() => drawingCommandManager.undo()}
      >
        <svg viewBox={TV_GLYPH_VIEW_BOX} style={GLYPH_STYLE} aria-hidden="true">
          <path fill="currentColor" d={TV_UNDO_PATH} />
        </svg>
      </ToolbarButton>
      <ToolbarButton
        size="icon"
        aria-label={t("toolbar.redo")}
        title={t("toolbar.redoShortcut")}
        tooltip={t("toolbar.redoShortcut")}
        disabled={!canRedo}
        dimWhenDisabled
        onClick={() => drawingCommandManager.redo()}
      >
        <svg viewBox={TV_GLYPH_VIEW_BOX} style={GLYPH_STYLE} aria-hidden="true">
          <path fill="currentColor" d={TV_REDO_PATH} />
        </svg>
      </ToolbarButton>
    </div>
  );
}
