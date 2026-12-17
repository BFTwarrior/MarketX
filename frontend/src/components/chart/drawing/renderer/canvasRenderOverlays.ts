import type { Drawing } from "@/types";
import type { Projector } from "../drawingRenderer";
import { getTool } from "../tools/ToolRegistry";
import { paintAnchor, resetAnchorRenderState, setAnchorRenderState, type ControlPointInteraction } from "./controlPoints";
import type { RenderFrameData } from "./CanvasRendererTypes";

export function paintHoverAnchors(
  context: CanvasRenderingContext2D,
  drawing: Drawing,
  projector: Projector,
  hoveredAnchorIndex: number,
): void {
  const adapter = getTool(drawing.tool);
  if (!adapter) return;
  const anchors = adapter.getAnchors(
    drawing,
    projector.toX,
    projector.toY,
    projector.paneHeight != null ? { height: projector.paneHeight } : undefined,
  );
  const hovered = anchors.find((anchor) => anchor.index === hoveredAnchorIndex);
  setAnchorRenderState({
    selected: false,
    hovered: hovered?.x != null && hovered.y != null
      ? { x: hovered.x, y: hovered.y }
      : null,
    phase: "hovered",
  });
  try {
    for (const anchor of anchors) {
      if (anchor.x == null || anchor.y == null) continue;
      const isRayEndpoint = anchor.target === "p3" &&
        ["trendline", "ray", "extendedLine"].includes(drawing.tool);
      paintAnchor(
        context,
        anchor.x,
        anchor.y,
        anchor.square,
        anchor.visualRadius,
        isRayEndpoint,
      );
    }
  } finally {
    resetAnchorRenderState();
  }
}

export function controlPointInteraction(
  data: RenderFrameData,
): ControlPointInteraction | undefined {
  const dragAnchor = data.machine?.dragAnchor ?? -1;
  if (data.draggingId) {
    if (dragAnchor < 0) return undefined;
    return {
      drawingId: data.draggingId,
      anchorIndex: dragAnchor,
      phase: data.livePoints?.has(data.draggingId) ? "dragging" : "pressed",
    };
  }
  if (data.hoveredId && (data.hoveredAnchorIndex ?? -1) >= 0) {
    return {
      drawingId: data.hoveredId,
      anchorIndex: data.hoveredAnchorIndex!,
      phase: "hovered",
    };
  }
  return undefined;
}
