"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Drawing, Point } from "@/types";
import type { ChartCtx } from "../ChartContext";
import type { DrawingLayerRuntimeState } from "./useDrawingLayerState";
import type { DrawingToolPreferences } from "./settings/drawingToolPreferences";
import { uid } from "@/utils/id";
import { resolveDrawingCreationDefaults } from "./settings/drawingToolPreferences";
import { CreateDrawingCommand, PropertyChangeCommand } from "./history/CommandManager";
import { TextEditSession, type TextEditOutcome } from "./interaction/TextEditSession";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { AttachedTextEditorKind } from "./interaction/TextEditSession";

export type DrawingTextEditor = {
 textEditSession: TextEditSession | null;
 setTextEditSession: Dispatch<SetStateAction<TextEditSession | null>>;
 textEditSessionRef: React.MutableRefObject<TextEditSession | null>;
 applyTextEditOutcome: (outcome: TextEditOutcome) => void;
 commitTextEditRef: React.MutableRefObject<() => boolean>;
 handleTextPlace: (tool: Drawing["tool"], point: Point, color: string) => void;
 handleToolbarTextEdit: (drawingId: string) => void;
 openDrawingSettings: (drawingId: string) => void;
};
export function useDrawingTextEditor(options: {
 ctx: ChartCtx | null;
 canvasRef: RefObject<HTMLCanvasElement | null>;
 stateRef: React.RefObject<DrawingLayerRuntimeState>;
 drawingToolPreferences: DrawingToolPreferences;
 symbol: string;
 addDrawing: (drawing: Drawing) => void;
 removeDrawing: (id: string) => void;
 updateDrawing: (arg: {id: string; patch: Partial<Drawing>}) => void;
 setEditingDrawing: (id: string | null) => void;
 execute: (command: CreateDrawingCommand | PropertyChangeCommand) => void;
 scheduleRedraw: () => void;
 toX: (time: number) => number | null;
 toY: (price: number) => number | null;
}): DrawingTextEditor {
 const {ctx, canvasRef, stateRef, drawingToolPreferences, symbol, addDrawing,
  removeDrawing, updateDrawing, setEditingDrawing, execute, scheduleRedraw, toX, toY} = options;
 const [textEditSession, setTextEditSession] = useState<TextEditSession | null>(null);
 const textEditSessionRef = useRef(textEditSession);
 textEditSessionRef.current = textEditSession;
 const applyTextEditOutcome = useCallback((outcome: TextEditOutcome) => {
  if (outcome.kind === "create") {
   removeDrawing(outcome.placeholderId);
   execute(new CreateDrawingCommand(addDrawing, removeDrawing, outcome.drawing));
  } else if (outcome.kind === "update") {
   execute(new PropertyChangeCommand(
    updateDrawing, outcome.drawingId,
    {text: outcome.newText}, {text: outcome.oldText},
   ));
  } else if (outcome.kind === "cancel-create") {
   removeDrawing(outcome.placeholderId);
  }
  setTextEditSession(null);
  scheduleRedraw();
 }, [addDrawing, execute, removeDrawing, scheduleRedraw, updateDrawing]);
 const commitTextEdit = useCallback(() => {
  const session = textEditSessionRef.current;
  if (!session) return false;
  applyTextEditOutcome(session.finish(session.draftText, false));
  return true;
 }, [applyTextEditOutcome]);
 const commitTextEditRef = useRef(commitTextEdit);
 commitTextEditRef.current = commitTextEdit;
 const previousSymbolRef = useRef(symbol);
 useEffect(() => {
  if (previousSymbolRef.current !== symbol && textEditSessionRef.current) {
   applyTextEditOutcome(textEditSessionRef.current.cancel());
  }
  previousSymbolRef.current = symbol;
 }, [applyTextEditOutcome, symbol]);
 useEffect(() => () => {
  const session = textEditSessionRef.current;
  if (session?.editorKind === "standalone") removeDrawing(session.drawingId);
 }, [removeDrawing]);

 const handleTextPlace = useCallback((tool: Drawing["tool"], point: Point, color: string) => {
  const canvas = canvasRef.current;
  if (!canvas || !ctx) return;
  const id = uid("dw");
  const x = ctx.chart.timeScale().timeToCoordinate(point.time as import("lightweight-charts").UTCTimestamp) ?? 0;
  const y = ctx.candleSeries.priceToCoordinate(point.price) ?? 0;
  const drawing = {
   ...resolveDrawingCreationDefaults(tool, drawingToolPreferences.toolDefaults[tool], color),
   id, tool, points: [point], text: "",
  } as Drawing;
  addDrawing(drawing);
  setTextEditSession(TextEditSession.standalone(drawing, {x, y}));
 }, [addDrawing, canvasRef, ctx, drawingToolPreferences.toolDefaults]);

 const handleToolbarTextEdit = useCallback((drawingId: string) => {
  const drawing = stateRef.current.drawings.find((item) => item.id === drawingId);
  if (!drawing) return;
  const point = drawing.points[0];
  const x = point ? toX(point.time) : null;
  const y = point ? toY(point.price) : null;
  if (drawing.tool === "callout") {
   setTextEditSession(TextEditSession.attached(drawing, "shape-center"));
   return;
  }
  if (drawing.tool === "text" || drawing.tool === "note" || drawing.tool === "comment") {
   if (x != null && y != null) setTextEditSession(TextEditSession.edit(drawing, {x, y}));
   return;
  }
  const entry = getDrawingToolManifestEntry(drawing.tool);
  const editorKind: AttachedTextEditorKind | null =
   entry.selectionTextEditor ?? (entry.styleFamily === "shape" ? "shape-center" : null);
  if (editorKind) setTextEditSession(TextEditSession.attached(drawing, editorKind));
 }, [setTextEditSession, stateRef, toX, toY]);

 const openDrawingSettings = useCallback((id: string) => {
  const drawing = stateRef.current.drawings.find((item) => item.id === id);
  if (!drawing) return;
  if (drawing.tool === "text" || drawing.tool === "note" ||
      drawing.tool === "comment" || drawing.tool === "callout") {
   const point = drawing.points[0];
   const x = point ? toX(point.time) : null;
   const y = point ? toY(point.price) : null;
   if (x != null && y != null) {
    setTextEditSession(drawing.tool === "callout"
     ? TextEditSession.attached(drawing, "shape-center")
     : TextEditSession.edit(drawing, {x, y}));
    return;
   }
  }
  setEditingDrawing(id);
 }, [setEditingDrawing, stateRef, toX, toY]);
 return {textEditSession, setTextEditSession, textEditSessionRef, applyTextEditOutcome,
  commitTextEditRef, handleTextPlace, handleToolbarTextEdit, openDrawingSettings};
}
