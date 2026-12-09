"use client";

import { useEffect } from "react";
import type { RefObject } from "react";
import type { Drawing } from "@/types";
import { useDrawingInteractionManager } from "./engine/DrawingEngine";
import { installDrawingLayerTestHarness } from "./drawingLayerTestHarness";
import { useShapeEditorPointerBridge } from "./useShapeEditorPointerBridge";
import { useDrawingRenderLoop } from "./useDrawingRenderLoop";
import { setChartInteractionLocked } from "../chartInteractionLock";
import { loadCompleteVolumeProfileHistory } from "./data/volumeProfileHistory";
import { useDrawingInteractionStateReader } from "./useDrawingInteractionStateReader";
import type { DrawingCoordinates } from "./useDrawingCoordinates";
import type { DrawingLayerModel } from "./useDrawingLayerState";
import type { DrawingTextEditor } from "./useDrawingTextEditor";
import type { DrawingRedrawScheduler } from "./useDrawingRedrawScheduler";

export function useDrawingLayerInteractions(options: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  model: DrawingLayerModel;
  coordinates: DrawingCoordinates;
  editor: DrawingTextEditor;
  redraw: DrawingRedrawScheduler;
  addDrawingWithHistory: (drawing: Drawing) => void;
}) {
  const { canvasRef, model, coordinates, editor, redraw, addDrawingWithHistory } = options;
  const getState = useDrawingInteractionStateReader({
    stateRef: model.stateRef,
    ctxRef: coordinates.ctxRef,
    visibleDrawingsCacheRef: model.interactionVisibleDrawingsCacheRef,
  });

  useShapeEditorPointerBridge({
    canvasRef,
    commitTextEditRef: editor.commitTextEditRef,
    textEditSessionRef: editor.textEditSessionRef,
  });

  const interaction = useDrawingInteractionManager({
    canvasRef,
    fromEvent: coordinates.fromEvent,
    toX: coordinates.toX,
    toY: coordinates.toY,
    getState,
    loadVolumeProfileHistory: loadCompleteVolumeProfileHistory,
    addDrawing: addDrawingWithHistory,
    updateDrawing: model.updateDrawing,
    removeDrawing: model.removeDrawing,
    selectDrawing: model.selectDrawing,
    toggleSelectDrawing: model.toggleSelectDrawing,
    setActiveTool: model.setActiveTool,
    scheduleRedraw: redraw.scheduleRedraw,
    commitMoves: model.commitMoves,
    executeCommand: model.execute,
    undo: model.undo,
    redo: model.redo,
    selectAll: model.selectAll,
    duplicateDrawing: model.duplicateDrawing,
    openDrawingSettings: editor.openDrawingSettings,
    onTextPlace: editor.handleTextPlace,
    snapPoint: coordinates.snapPoint,
    freezeChart: coordinates.freezeChart,
    cancellationKey: `${model.symbol}:${model.drawingLayoutId}:${model.drawingChartId}`,
  });

  const {
    removeDrawing,
    selectDrawing,
    setActiveTool,
    setSymbol,
    setTimeframe,
  } = model;
  const commandManager = model.manager;
  const { fromEvent, toX, toY } = coordinates;
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    return installDrawingLayerTestHarness({
      canvasRef,
      ctxRef: coordinates.ctxRef,
      stateRef: model.stateRef,
      machineRef: interaction.machineRef,
      commandManager,
      toX,
      toY,
      fromEvent,
      removeDrawing,
      selectDrawing,
      reset: interaction.reset,
      applyActiveTool: setActiveTool,
      applySymbol: setSymbol,
      applyTimeframe: setTimeframe,
    });
  }, [commandManager, fromEvent, interaction.machineRef, interaction.reset, removeDrawing, selectDrawing, setActiveTool, setSymbol, setTimeframe, toX, toY]);

  useEffect(() => {
    const chart = coordinates.ctxRef.current?.chart;
    if (!chart) return;
    const busy = interaction.machine.state !== "Idle";
    setChartInteractionLocked(chart, "drawing-state", busy);
    return () => setChartInteractionLocked(chart, "drawing-state", false);
  }, [interaction.machine.state]);

  useDrawingRenderLoop({
    ctx: model.ctx,
    canvasRef,
    ctxRef: coordinates.ctxRef,
    drawingIdRef: interaction.drawingIdRef,
    hoveredIdRef: interaction.hoveredIdRef,
    hoveredAnchorIndexRef: interaction.hoveredAnchorIndexRef,
    anchorBackgroundRef: model.anchorBackgroundRef,
    livePointsRef: interaction.livePointsRef,
    machineRef: interaction.machineRef,
    markDirtyRef: redraw.markDirtyRef,
    stateRef: model.stateRef,
    textEditSessionRef: editor.textEditSessionRef,
    toX: coordinates.toX,
    toY: coordinates.toY,
    applyTextEditOutcome: editor.applyTextEditOutcome,
    selectDrawing: model.selectDrawing,
    updateDrawing: model.updateDrawing,
  });

  return interaction;
}
