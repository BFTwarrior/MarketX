"use client";

import { useEffect, type RefObject } from "react";
import type { Drawing, DrawingTool } from "@/types";
import type { Command, DrawingMoveChange } from "../history/CommandManager";
import { nudgeDrawingPoints } from "./drawingNudge";
import type { Machine } from "./machine";
import { handleDrawingShortcut } from "./drawingKeyboardShortcutActions";

export type DrawingKeyboardOptions = {
  getState: () => {
    drawings: Drawing[];
    selectedDrawingId: string | null;
    selectedDrawingIds: Set<string>;
    activeTool: DrawingTool;
    drawingsLocked?: boolean;
    adapterContext: Parameters<typeof nudgeDrawingPoints>[2];
  };
  machineRef: RefObject<Machine>;
  creationSessionRef: RefObject<{ cancel: () => unknown } | null>;
  clipboardRef: RefObject<Drawing | null>;
  applyCreationOutcome: (outcome: unknown) => void;
  reset: () => void;
  setActiveTool: (tool: DrawingTool) => void;
  addDrawing: (drawing: Drawing) => void;
  removeDrawing: (id: string) => void;
  selectDrawing: (id: string | null) => void;
  commitMoves: (changes: readonly DrawingMoveChange[]) => void;
  scheduleRedraw: () => void;
  undo?: () => void;
  redo?: () => void;
  selectAll?: () => void;
  executeCommand?: (command: Command) => void;
};

export function useDrawingKeyboardShortcuts(options: DrawingKeyboardOptions): void {
  const {
    getState,
    machineRef,
    creationSessionRef,
    clipboardRef,
    applyCreationOutcome,
    reset,
    setActiveTool,
    addDrawing,
    removeDrawing,
    selectDrawing,
    commitMoves,
    scheduleRedraw,
    undo,
    redo,
    selectAll,
    executeCommand,
  } = options;
  useEffect(() => {
    const currentOptions: DrawingKeyboardOptions = {
      getState, machineRef, creationSessionRef, clipboardRef, applyCreationOutcome,
      reset, setActiveTool, addDrawing, removeDrawing, selectDrawing, commitMoves,
      scheduleRedraw, undo, redo, selectAll, executeCommand,
    };
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      handleDrawingShortcut(event, tag, currentOptions);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    undo,
    redo,
    reset,
    setActiveTool,
    selectAll,
    addDrawing,
    removeDrawing,
    executeCommand,
    commitMoves,
    selectDrawing,
    getState,
    applyCreationOutcome,
    clipboardRef,
    creationSessionRef,
    machineRef,
    scheduleRedraw,
  ]);
}
