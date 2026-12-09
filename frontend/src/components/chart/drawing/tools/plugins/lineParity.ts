import type { Drawing } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { Segment } from "./lineGeometry";
import { segmentMiddlePoint, showsMiddlePoint } from "./lineGeometry";
import { ANCHOR_RADIUS, arrowHead, chip, handle, line, renderLineText } from "./shared";
import { drawPriceAxisValueLabel } from "./axisLabels";
import { lineStatItems, lineStatsAnchor } from "./lineStats";

import { MIDPOINT_LINE_GAP, lineMidpointRadius, paintAnchor } from "../../renderer/controlPoints";

export function strokeTwoPointLine(
  g: CanvasRenderingContext2D,
  drawing: Drawing,
  anchors: Segment,
  body: Segment,
  selected: boolean,
  proj: Projector,
) {
  const showGap = showsMiddlePoint(drawing) && (selected || proj.hoveredDrawingId === drawing.id);
  if (showGap) {
    const middle = segmentMiddlePoint(anchors);
    const radius = lineMidpointRadius(drawing.midpointRadius, drawing.endpointRadius);
    // User reference: a narrow clear gap separates the midpoint and the body.
    // Clip the stroke only, so dashed lines keep their original phase.
    g.save();
    g.beginPath();
    g.rect(0, 0, proj.width, proj.height);
    g.arc(middle.x, middle.y, radius + MIDPOINT_LINE_GAP, 0, Math.PI * 2);
    g.clip("evenodd");
  }
  try {
    line(g, body.a.x, body.a.y, body.b.x, body.b.y);
  } finally {
    if (showGap) g.restore();
  }
}

/** Shared visual controls documented for Trendline, Ray, and Extended Line. */
export function renderTwoPointLineParity(
  g: CanvasRenderingContext2D,
  drawing: Drawing,
  anchors: Segment,
  rendered: Segment,
  selected: boolean,
  proj: Projector,
) {
  const arrowSize = Math.max(10, (drawing.lineWidth ?? 1.5) * 4);
  if (drawing.lineStart === "arrow") {
    arrowHead(g, rendered.b.x, rendered.b.y, rendered.a.x, rendered.a.y, drawing.color, arrowSize);
  }
  if (drawing.lineEnd === "arrow") {
    arrowHead(g, rendered.a.x, rendered.a.y, rendered.b.x, rendered.b.y, drawing.color, arrowSize);
  }

  renderLineText(g, drawing, anchors.a.x, anchors.a.y, anchors.b.x, anchors.b.y, selected, proj.language);
  if (selected) {
    // Endpoint and midpoint anchors carry independent visual radii; the
    // interaction geometry (hit testing, drag transforms) is untouched.
    const endpointRadius = drawing.endpointRadius ?? ANCHOR_RADIUS;
    handle(g, anchors.a.x, anchors.a.y, drawing.color, endpointRadius);
    handle(g, anchors.b.x, anchors.b.y, drawing.color, endpointRadius);
    // Keep the move marker visually distinct from the resize handles.
    if (showsMiddlePoint(drawing)) {
      const middle = segmentMiddlePoint(anchors);
      paintAnchor(g, middle.x, middle.y, false, lineMidpointRadius(drawing.midpointRadius, drawing.endpointRadius), true);
    }
  }
  if (drawing.showPriceLabels) {
    drawPriceAxisValueLabel(
      g,
      drawing.points[0].price,
      drawing.color,
      proj,
      anchors.a.y,
    );
    drawPriceAxisValueLabel(
      g,
      drawing.points[1].price,
      drawing.color,
      proj,
      anchors.b.y,
    );
  }
  const stats = lineStatItems(drawing, anchors, proj);
  const always = drawing.alwaysShowLineStats ?? drawing.showStats === true;
  if (stats.length > 0 && (selected || always)) {
    const origin = lineStatsAnchor(
      anchors,
      drawing.lineStatsPosition ?? "auto",
      proj.width,
    );
    stats.forEach((stat, index) => {
      chip(
        g,
        stat.text,
        origin.x,
        origin.y + index * 18,
        drawing.color,
      );
    });
  }
}
