"use client";

import type { RefObject } from "react";
import type { Drawing } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import type { TextEditSession } from "./interaction/TextEditSession";
import {
  resolveSelectionTextOverlay,
  type SelectionTextOverlayTarget,
} from "./overlays/drawingOverlayTargets";
import type { DrawingMarketContext } from "./useDrawingLayerState";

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
  const {
    canvasRef,
    machineState,
    visibleDrawings,
    selectedDrawingId,
    textEditSession,
    toX,
    toY,
    marketContext,
    language,
  } = options;
  const shapeLabelTarget = machineState === "Idle"
    ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "shape-center", toX, toY)
    : null;
  const shapeTextEditorTarget = textEditSession?.editorKind === "shape-center"
    ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "shape-center", toX, toY)
    : null;
  const trendLineTextTarget = machineState === "Idle"
    ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "line-midpoint", toX, toY)
    : null;
  const offsetBlankTextTarget = !trendLineTextTarget?.drawing.text?.trim();
  const trendLineTextEditorTarget = textEditSession?.editorKind === "line-midpoint"
    ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "line-midpoint", toX, toY)
    : null;
  const overlayViewport = {
    width: canvasRef.current?.getBoundingClientRect().width ?? 0,
    height: canvasRef.current?.getBoundingClientRect().height ?? 0,
    market: marketContext,
    language,
  };
  const axisPriceTextTarget = machineState === "Idle"
    ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "axis-price", toX, toY, overlayViewport)
    : null;
  const axisTimeTextTarget = machineState === "Idle"
    ? resolveSelectionTextOverlay(visibleDrawings, selectedDrawingId, "axis-time", toX, toY, overlayViewport)
    : null;
  const axisPriceTextEditorTarget = textEditSession?.editorKind === "axis-price"
    ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "axis-price", toX, toY, overlayViewport)
    : null;
  const axisTimeTextEditorTarget = textEditSession?.editorKind === "axis-time"
    ? resolveSelectionTextOverlay(visibleDrawings, textEditSession.drawingId, "axis-time", toX, toY, overlayViewport)
    : null;

  return {
    shapeLabelTarget,
    shapeTextEditorTarget,
    trendLineTextTarget,
    trendLineTextEditorTarget,
    axisPriceTextTarget,
    axisTimeTextTarget,
    axisPriceTextEditorTarget,
    axisTimeTextEditorTarget,
    offsetBlankTextTarget,
  };
}
