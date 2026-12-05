"use client";
import { useMemo } from "react";
import type { RefObject } from "react";
import type { Drawing } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import type { DrawingMarketContext } from "./drawingRenderer";
import type { TextEditSession } from "./interaction/TextEditSession";
import { resolveSelectionTextOverlay, type SelectionTextOverlayTarget } from "./overlays/drawingOverlayTargets";

export type DrawingOverlayTargets = {
 shapeLabelTarget: SelectionTextOverlayTarget | null;
 shapeTextEditorTarget: SelectionTextOverlayTarget | null;
 trendLineTextTarget: SelectionTextOverlayTarget | null;
 trendLineTextEditorTarget: SelectionTextOverlayTarget | null;
 axisPriceTextTarget: SelectionTextOverlayTarget | null;
 axisTimeTextTarget: SelectionTextOverlayTarget | null;
 axisPriceTextEditorTarget: SelectionTextOverlayTarget | null;
 axisTimeTextEditorTarget: SelectionTextOverlayTarget | null;
 offsetBlankTextTarget: boolean;
};
export function useDrawingOverlayTargets(options: {
 canvasRef: RefObject<HTMLCanvasElement | null>;
 machineState: string;
 visibleDrawings: Drawing[];
 selectedDrawingId: string | null;
 textEditSession: TextEditSession | null;
 toX: (time: number) => number | null;
 toY: (price: number) => number | null;
 marketContext: DrawingMarketContext;
 language: AppLanguage;
}): DrawingOverlayTargets {
 const {canvasRef, machineState, visibleDrawings, selectedDrawingId,
  textEditSession, toX, toY, marketContext, language} = options;
 const width = canvasRef.current?.getBoundingClientRect().width ?? 0;
 const height = canvasRef.current?.getBoundingClientRect().height ?? 0;
 return useMemo(() => {
  const idle = machineState === "Idle";
  const viewport = {width, height, market: marketContext, language};
  const shapeLabelTarget = idle
   ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "shape-center", toX, toY)
   : null;
  const shapeTextEditorTarget = textEditSession?.editorKind === "shape-center"
   ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "shape-center", toX, toY)
   : null;
  const trendLineTextTarget = idle
   ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "line-midpoint", toX, toY)
   : null;
  const trendLineTextEditorTarget = textEditSession?.editorKind === "line-midpoint"
   ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "line-midpoint", toX, toY)
   : null;
  const axisPriceTextTarget = idle
   ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "axis-price", toX, toY, viewport)
   : null;
  const axisTimeTextTarget = idle
   ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "axis-time", toX, toY, viewport)
   : null;
  const axisPriceTextEditorTarget = textEditSession?.editorKind === "axis-price"
   ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "axis-price", toX, toY, viewport)
   : null;
  const axisTimeTextEditorTarget = textEditSession?.editorKind === "axis-time"
   ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "axis-time", toX, toY, viewport)
   : null;
  return {
   shapeLabelTarget, shapeTextEditorTarget, trendLineTextTarget, trendLineTextEditorTarget,
   axisPriceTextTarget, axisTimeTextTarget, axisPriceTextEditorTarget, axisTimeTextEditorTarget,
   offsetBlankTextTarget: !trendLineTextTarget?.drawing.text?.trim(),
  };
 }, [height, language, machineState, marketContext, selectedDrawingId, textEditSession,
  toX, toY, visibleDrawings, width]);
}
