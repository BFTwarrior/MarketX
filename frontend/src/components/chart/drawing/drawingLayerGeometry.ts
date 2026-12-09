"use client";

import type { SelectionTextOverlayTarget } from "./overlays/drawingOverlayTargets";

/**
 * Geometry for the inline text editor the drawing layer floats over the canvas:
 * how wide it may grow, and where its vertical centre sits for each
 * `textVAlign` setting.
 *
 * Extracted from `DrawingLayer.tsx` so the layer file is about drawing state and
 * the canvas loop, while "where exactly does the editor box go" is a pure
 * function that can be reasoned about on its own.
 *
 * Rule for future work: pure functions and constants only — no React, no store.
 */

export const MAX_INLINE_TEXT_EDITOR_WIDTH = 320;
export const STANDALONE_TEXT_EDITOR_WIDTH = 160;
export const EMPTY_SELECTED_DRAWING_IDS = new Set<string>();

export function boundedTextEditorWidth(width: number, minimum: number): number {
  return Math.min(
    MAX_INLINE_TEXT_EDITOR_WIDTH,
    Math.max(minimum, width),
  );
}

export function shapeTextEditorY(target: SelectionTextOverlayTarget): number {
  const height = target.height ?? 20;
  const drawing = target.drawing;
  const fontSize = drawing.fontSize ?? 14;
  const editorHeight = Math.max(20, Math.ceil(fontSize * 1.4));
  const verticalAlign = drawing.textVAlign ?? "middle";
  if (verticalAlign === "top") {
    return target.y - height / 2 + 6 + editorHeight / 2;
  }
  if (verticalAlign === "bottom") {
    return target.y + height / 2 - 6 - editorHeight / 2;
  }
  return target.y;
}
