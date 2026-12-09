"use client";

import { useRef } from "react";
import { useDrawingLayerState } from "./drawing/useDrawingLayerState";
import { useDrawingCoordinates } from "./drawing/useDrawingCoordinates";
import { useDrawingTextEditor } from "./drawing/useDrawingTextEditor";
import { useDrawingViewportActions } from "./drawing/useDrawingViewportActions";
import {
  useDrawingRedrawInvalidation,
  useDrawingRedrawScheduler,
} from "./drawing/useDrawingRedrawScheduler";
import { useDrawingLayerCommands } from "./drawing/useDrawingLayerCommands";
import { useDrawingLayerInteractions } from "./drawing/useDrawingLayerInteractions";
import { useDrawingOverlayTargets } from "./drawing/useDrawingOverlayTargets";
import {
  DrawingLayerCanvasChrome,
  DrawingLayerTextEditors,
  DrawingLayerTextTargets,
} from "./drawing/DrawingLayerOverlays";

export function DrawingLayer() {
  const model = useDrawingLayerState();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coordinates = useDrawingCoordinates({
    ctx: model.ctx,
    canvasRef,
    candles: model.candles,
    drawingToolPreferences: model.drawingToolPreferences,
  });
  const redraw = useDrawingRedrawScheduler();
  const addDrawingWithHistory = useDrawingLayerCommands({
    canvasRef,
    ctxRef: coordinates.ctxRef,
    addDrawing: model.addDrawing,
    removeDrawing: model.removeDrawing,
    execute: model.execute,
    toX: coordinates.toX,
  });
  const editor = useDrawingTextEditor({
    ctx: model.ctx,
    canvasRef,
    stateRef: model.stateRef,
    drawingToolPreferences: model.drawingToolPreferences,
    symbol: model.symbol,
    addDrawing: model.addDrawing,
    removeDrawing: model.removeDrawing,
    updateDrawing: model.updateDrawing,
    setEditingDrawing: model.setEditingDrawing,
    execute: model.execute,
    scheduleRedraw: redraw.scheduleRedraw,
    toX: coordinates.toX,
    toY: coordinates.toY,
  });

  useDrawingRedrawInvalidation(redraw.markDirtyRef, {
    drawings: model.drawings,
    visibleDrawings: model.visibleDrawings,
    selectedDrawingId: model.selectedDrawingId,
    selectedDrawingIds: model.selectedDrawingIds,
    drawColor: model.drawColor,
    activeTool: model.activeTool,
    symbol: model.symbol,
    timeframe: model.timeframe,
    marketContext: model.marketContext,
    language: model.language,
    textEditDrawingId: editor.textEditSession?.drawingId,
  });
  const interaction = useDrawingLayerInteractions({
    canvasRef,
    model,
    coordinates,
    editor,
    redraw,
    addDrawingWithHistory,
  });
  const { zoomToArea } = useDrawingViewportActions(coordinates.ctxRef);
  const targets = useDrawingOverlayTargets({
    canvasRef,
    machineState: interaction.machine.state,
    visibleDrawings: model.visibleDrawings,
    selectedDrawingId: model.selectedDrawingId,
    textEditSession: editor.textEditSession,
    toX: coordinates.toX,
    toY: coordinates.toY,
    marketContext: model.marketContext,
    language: model.language,
  });

  return (
    <>
      <DrawingLayerCanvasChrome
        canvasRef={canvasRef}
        activeTool={model.activeTool}
        drawColor={model.drawColor}
        cursorStyle={interaction.cursorStyle}
        zoomToArea={zoomToArea}
        textEditSession={editor.textEditSession}
        hoveredDrawingId={interaction.hoveredDrawingId}
        onEditText={editor.handleToolbarTextEdit}
        ctxMenu={interaction.ctxMenu}
        setCtxMenu={interaction.setCtxMenu}
      />
      <DrawingLayerTextTargets
        targets={targets}
        textEditSession={editor.textEditSession}
        setTextEditSession={editor.setTextEditSession}
        t={model.t}
        lineTextHintOwner={interaction.lineTextHintOwner}
      />
      <DrawingLayerTextEditors
        targets={targets}
        textEditSession={editor.textEditSession}
        setTextEditSession={editor.setTextEditSession}
        applyTextEditOutcome={editor.applyTextEditOutcome}
      />
    </>
  );
}
