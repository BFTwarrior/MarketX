"use client";

import { useCallback } from "react";
import type { RefObject } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import type { Drawing, Point } from "@/types";
import type { ChartCtx } from "../ChartContext";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
import { resolveDrawingCreationDefaults } from "./settings/drawingToolPreferences";
import { TextEditSession } from "./interaction/TextEditSession";
import {
  CreateDrawingCommand,
  PropertyChangeCommand,
} from "./history/CommandManager";
import { uid } from "@/utils/id";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { useDrawingTextEditorSession } from "./useDrawingTextEditorSession";

export type DrawingTextEditSession = TextEditSession | null;

export type DrawingTextEditorOptions = {
  ctx: ChartCtx | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stateRef: RefObject<{ drawings: Drawing[] }>;
  drawingToolPreferences: DrawingToolPreferences;
  symbol: string;
  addDrawing: (drawing: Drawing) => void;
  removeDrawing: (id: string) => void;
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
  setEditingDrawing: (id: string | null) => void;
  execute: (command: CreateDrawingCommand | PropertyChangeCommand) => void;
  scheduleRedraw: () => void;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
};

export function useDrawingTextEditor(options: DrawingTextEditorOptions) {
  const {
    ctx,
    canvasRef,
    stateRef,
    drawingToolPreferences,
    symbol,
    addDrawing,
    removeDrawing,
    updateDrawing,
    setEditingDrawing,
    execute,
    scheduleRedraw,
    toX,
    toY,
  } = options;
  const session = useDrawingTextEditorSession({
    symbol,
    addDrawing,
    removeDrawing,
    updateDrawing,
    execute,
    scheduleRedraw,
  });

  const handleTextPlace = useCallback(
    (tool: Drawing["tool"], point: Point, color: string) => {
      if (!canvasRef.current || !ctx) return;
      const id = uid("dw");
      const x = ctx.chart.timeScale().timeToCoordinate(point.time as UTCTimestamp) ?? 0;
      const y = ctx.candleSeries.priceToCoordinate(point.price) ?? 0;
      const drawing: Drawing = {
        ...resolveDrawingCreationDefaults(
          tool,
          drawingToolPreferences.toolDefaults[tool],
          color,
        ),
        id,
        tool,
        points: [point],
        text: "",
      } as Drawing;
      addDrawing(drawing);
      session.setTextEditSession(TextEditSession.standalone(drawing, { x, y }));
    },
    [addDrawing, canvasRef, ctx, drawingToolPreferences.toolDefaults, session.setTextEditSession],
  );

  const openDrawingSettings = useCallback((id: string) => {
    const drawing = stateRef.current.drawings.find((item) => item.id === id);
    if (!drawing) return;
    if (
      drawing.tool === "text" ||
      drawing.tool === "note" ||
      drawing.tool === "comment" ||
      drawing.tool === "callout"
    ) {
      const point = drawing.points[0];
      const x = point ? toX(point.time) : null;
      const y = point ? toY(point.price) : null;
      if (x != null && y != null) {
        session.setTextEditSession(
          drawing.tool === "callout"
            ? TextEditSession.attached(drawing, "shape-center")
            : TextEditSession.edit(drawing, { x, y }),
        );
        return;
      }
    }
    setEditingDrawing(id);
  }, [setEditingDrawing, session.setTextEditSession, stateRef, toX, toY]);

  const handleToolbarTextEdit = useCallback((drawingId: string) => {
    const drawing = stateRef.current.drawings.find((item) => item.id === drawingId);
    if (!drawing) return;
    const point = drawing.points[0];
    const x = point ? toX(point.time) : null;
    const y = point ? toY(point.price) : null;
    if (drawing.tool === "callout") {
      session.setTextEditSession(TextEditSession.attached(drawing, "shape-center"));
      return;
    }
    if (drawing.tool === "text" || drawing.tool === "note" || drawing.tool === "comment") {
      if (x != null && y != null) {
        session.setTextEditSession(TextEditSession.edit(drawing, { x, y }));
      }
      return;
    }
    const entry = getDrawingToolManifestEntry(drawing.tool);
    const editorKind = entry.selectionTextEditor ??
      (entry.styleFamily === "shape" ? "shape-center" : null);
    if (editorKind) session.setTextEditSession(TextEditSession.attached(drawing, editorKind));
  }, [session.setTextEditSession, stateRef, toX, toY]);

  return {
    ...session,
    handleTextPlace,
    openDrawingSettings,
    handleToolbarTextEdit,
  };
}

export type DrawingTextEditor = ReturnType<typeof useDrawingTextEditor>;
