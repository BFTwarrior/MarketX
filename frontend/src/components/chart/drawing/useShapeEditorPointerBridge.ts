"use client";

import { useEffect } from "react";
import type { RefObject } from "react";

/**
 * Bridges the canvas to the inline shape-text editor: a pointer-down on the
 * canvas while a shape's text is being edited must commit or cancel that edit
 * before the drawing layer sees the event, otherwise the click both ends the
 * edit and starts a new interaction.
 *
 * Extracted from `DrawingLayer.tsx`. Kept separate from the render loop because
 * it is a capture-phase listener with its own lifecycle, and because getting it
 * wrong produces a bug (double-handled clicks) that is hard to attribute.
 */

export type ShapeEditorPointerBridgeDeps = {
  canvasRef: RefObject<any>;
  commitTextEditRef: RefObject<any>;
  textEditSessionRef: RefObject<any>;
};

export function useShapeEditorPointerBridge(deps: ShapeEditorPointerBridgeDeps) {
  const {
    canvasRef,
    commitTextEditRef,
    textEditSessionRef,
  } = deps;

  useEffect(() => {
    const handleShapeEditorCanvasPointerDown = (event: PointerEvent) => {
      if (!textEditSessionRef.current) return;
      const target = event.target as Element | null;
      if (target?.closest?.("[data-inline-text-editor]")) return;
      if (target?.closest?.("[data-chart-ui],[data-drawing-toolbar]")) return;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const insideCanvas =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!insideCanvas) return;

      // TradingView treats attached text editing as an edit state of the drawing.
      // The first chart click/drag outside the input completes editing; it must
      // not also start a body drag that leaves the editor visually detached.
      if (commitTextEditRef.current()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();
      }
    };
    document.addEventListener(
      "pointerdown",
      handleShapeEditorCanvasPointerDown,
      true,
    );
    return () => {
      document.removeEventListener(
        "pointerdown",
        handleShapeEditorCanvasPointerDown,
        true,
      );
    };

  // Refs and the text-edit session are stable for the life of the
  // layer; the bridge must not re-subscribe when they change identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
