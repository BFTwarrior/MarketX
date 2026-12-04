"use client";

import { useEffect, type RefObject } from "react";
import type { Drawing, DrawingTool } from "@/types";
import {
  DeleteDrawingsCommand,
  DuplicateDrawingCommand,
  type Command,
  type DrawingMoveChange,
} from "../history/CommandManager";
import {
  nudgeDrawingPoints,
  type DrawingNudgeDirection,
} from "./drawingNudge";
import type { Machine } from "./machine";

/**
 * The drawing layer's global keyboard shortcuts: undo/redo, copy/paste, delete,
 * duplicate, select-all, Escape, and arrow-key nudging.
 *
 * Extracted from `useDrawingInteractionManager` because it is the one part of
 * that hook that touches no pointer state — it only reads the current drawing
 * state and issues commands. Keeping it separate means the pointer state machine
 * file is about dragging, and this file is about keys.
 *
 * Delegation guard: while a delegated tool (position tool, SMC, etc.) owns the
 * interaction, Delete/Backspace/c/v/arrows must NOT be intercepted — those keys
 * belong to the owning tool.
 */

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
  isDelegatedDrawingRef: RefObject<((drawing: Drawing) => boolean | undefined) | undefined>;
  shouldDelegateToolRef: RefObject<((tool: DrawingTool) => boolean | undefined) | undefined>;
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

export function useDrawingKeyboardShortcuts(options: DrawingKeyboardOptions) {
  const {
    getState, machineRef, creationSessionRef, clipboardRef,
    isDelegatedDrawingRef, shouldDelegateToolRef, applyCreationOutcome,
    reset, setActiveTool, addDrawing, removeDrawing, selectDrawing,
    commitMoves, scheduleRedraw, undo, redo, selectAll, executeCommand,
  } = options;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const current = getState();
      const selectedIds = current.selectedDrawingIds.size > 0
        ? current.selectedDrawingIds
        : current.selectedDrawingId
          ? new Set([current.selectedDrawingId])
          : new Set<string>();
      const hasDelegatedSelection = current.drawings.some(
        (drawing) => selectedIds.has(drawing.id) && isDelegatedDrawingRef.current?.(drawing),
      );
      if (
        (e.key === "Escape" && shouldDelegateToolRef.current?.(current.activeTool)) ||
        (hasDelegatedSelection && ["Delete", "Backspace", "d", "c", "v", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key))
      ) return;
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();
      // Match KeyZ under IME ("Process") alongside "z"/"Z" so Ctrl+Z works after Delete.
      const isUndoKey = keyLower === "z" || (e.key === "Process" && e.code === "KeyZ");
      if (isUndoKey && mod && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        undo?.();
        return;
      }
      if (isUndoKey && mod && e.shiftKey && !e.altKey) {
        e.preventDefault();
        redo?.();
        return;
      }
      if (keyLower === "y" && mod && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        redo?.();
        return;
      }
      if (e.key === "c" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        const id = getState().selectedDrawingId;
        if (id)
          clipboardRef.current =
            getState().drawings.find((x) => x.id === id) ?? null;
        return;
      }
      if (e.key === "v" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        const src = clipboardRef.current;
        // executeCommand alone both creates the copy (with a fresh id) and
        // records undo — do NOT also call addDrawing directly here, or paste
        // creates two independent copies (confirmed via a real repro).
        if (src && executeCommand) {
          executeCommand(
            new DuplicateDrawingCommand(addDrawing, removeDrawing, src),
          );
        }
        return;
      }
      if (e.key === "Escape") {
        const session = creationSessionRef.current;
        if (machineRef.current.state === "Drawing" && session) {
          applyCreationOutcome(session.cancel());
        } else {
          reset();
        }
        setActiveTool("crosshair");
        return;
      }
      if (e.key === "a" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        selectAll?.();
        return;
      }

      const nudgeDirection: DrawingNudgeDirection | undefined = {
        ArrowLeft: "left",
        ArrowRight: "right",
        ArrowUp: "up",
        ArrowDown: "down",
      }[e.key] as DrawingNudgeDirection | undefined;
      if (
        nudgeDirection &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        machineRef.current.state === "Idle" &&
        tag !== "BUTTON" &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        const snapshot = getState();
        const nudgeIds = snapshot.selectedDrawingIds.size > 0
          ? snapshot.selectedDrawingIds
          : snapshot.selectedDrawingId
            ? new Set([snapshot.selectedDrawingId])
            : new Set<string>();
        const changes: DrawingMoveChange[] = snapshot.drawings
          .filter((drawing) =>
            nudgeIds.has(drawing.id) &&
            !snapshot.drawingsLocked &&
            !drawing.locked
          )
          .flatMap((drawing) => {
            const points = nudgeDrawingPoints(
              drawing.points,
              nudgeDirection,
              snapshot.adapterContext,
            );
            const changed = drawing.points.some((point, index) =>
              point.time !== points[index]?.time ||
              point.price !== points[index]?.price
            );
            return changed
              ? [{
                  id: drawing.id,
                  oldPatch: { points: drawing.points },
                  newPatch: { points },
                }]
              : [];
          });
        if (changes.length > 0) {
          e.preventDefault();
          commitMoves(changes);
          scheduleRedraw();
        }
        return;
      }

      // Multi-delete
      if ((e.key === "Delete" || e.key === "Backspace") && executeCommand) {
        const selIds = getState().selectedDrawingIds;
        const selected = getState().drawings.filter((drawing) => selIds.has(drawing.id));
        if (selected.length > 0) {
          e.preventDefault();
          executeCommand(new DeleteDrawingsCommand(
            addDrawing,
            removeDrawing,
            selected,
            () => selectDrawing(null),
            () => undefined,
          ));
        }
      }
      if (e.key === "d" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        const id = getState().selectedDrawingId;
        if (id) {
          const d = getState().drawings.find((x) => x.id === id);
          // executeCommand alone both creates the copy and records undo — do
          // NOT also call duplicateDrawing() here, or Ctrl+D creates two
          // independent copies with two different ids (confirmed via a real
          // repro). onCreated re-selects the new copy, matching what
          // duplicateDrawing() used to do as a side effect.
          if (d && executeCommand) {
            executeCommand(
              new DuplicateDrawingCommand(addDrawing, removeDrawing, d, (copy) =>
                selectDrawing(copy.id),
              ),
            );
          }
        }
      }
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
    isDelegatedDrawingRef,
    machineRef,
    scheduleRedraw,
    shouldDelegateToolRef,
  ]);
}
