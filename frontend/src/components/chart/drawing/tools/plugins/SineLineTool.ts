/** TradingView-style sine line: the second anchor is one quarter-cycle away. */
import type { Drawing, Point } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import {
  defaultMovePoints,
  registerTool,
  type DrawingToolPlugin,
} from "../ToolRegistry";
import { handle } from "./shared";
import {
  anchorHits,
  anchorsFromProjected,
  projectPoints,
  segmentBodyHits,
  visiblePoints,
} from "./shapeGeometry";
import { fullViewportBounds } from "./lineGeometry";

const MAX_SAMPLES = 720;

export interface SinePoint {
  x: number;
  y: number;
}

/** Build a stable screen-space wave while preserving the two chart anchors. */
export function sampleSineLine(
  first: SinePoint,
  quarter: SinePoint,
  right: number,
): SinePoint[] {
  const quarterWidth = quarter.x - first.x;
  if (!Number.isFinite(quarterWidth) || Math.abs(quarterWidth) < 1) return [];
  const distance = right - first.x;
  const count = Math.max(2, Math.min(MAX_SAMPLES, Math.ceil(Math.abs(distance) / 3)));
  const amplitude = quarter.y - first.y;
  return Array.from({ length: count + 1 }, (_, index) => {
    const x = first.x + distance * index / count;
    const phase = (x - first.x) / quarterWidth * Math.PI / 2;
    return { x, y: first.y + amplitude * Math.sin(phase) };
  });
}

function projected(
  points: readonly Point[],
  toX: HitTestProjector,
  toY: HitTestProjector,
  width: number,
) {
  const raw = projectPoints(points.slice(0, 2), toX, toY);
  const [first, quarter] = visiblePoints(raw);
  if (!first || !quarter) return null;
  const wave = sampleSineLine(first, quarter, width);
  return wave.length > 1 ? { raw, first, quarter, wave } : null;
}

const plugin: DrawingToolPlugin = {
  tool: "sineLine",
  minPoints: 2,
  render(g: CanvasRenderingContext2D, drawing: Drawing, projector: Projector, selected: boolean) {
    const geometry = projected(drawing.points, projector.toX, projector.toY, projector.width);
    if (!geometry) return;
    g.save();
    g.beginPath();
    g.moveTo(geometry.wave[0].x, geometry.wave[0].y);
    for (const point of geometry.wave.slice(1)) g.lineTo(point.x, point.y);
    g.stroke();
    if (selected) {
      handle(g, geometry.first.x, geometry.first.y, drawing.color);
      handle(g, geometry.quarter.x, geometry.quarter.y, drawing.color);
    }
    g.restore();
  },
  hitTest(drawing: Drawing, px: number, py: number, toX: HitTestProjector, toY: HitTestProjector): HitResult[] {
    const geometry = projected(drawing.points, toX, toY, Math.max(10_000, px + 1));
    if (!geometry) return [];
    return [
      ...anchorHits(drawing, geometry.raw, px, py),
      ...segmentBodyHits(drawing, geometry.wave, px, py),
    ];
  },
  getAnchors(drawing, toX, toY) {
    return anchorsFromProjected(projectPoints(drawing.points.slice(0, 2), toX, toY));
  },
  movePoints: defaultMovePoints,
  boundingBox() {
    return fullViewportBounds();
  },
};

registerTool(plugin);
