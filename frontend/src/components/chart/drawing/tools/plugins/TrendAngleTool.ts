/**
 * TrendAngleTool - finite two-point line with an angle arc and label.
 */
import type { Drawing } from "@/types";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Projector } from "../../drawingRenderer";
import {
  type DrawingToolPlugin,
  registerTool,
  defaultMovePoints,
} from "../ToolRegistry";
import { line, angleDeg, angleArc, canvasFont } from "./shared";
import { renderTwoPointLineParity } from "./lineParity";
import {
  extendBodyHits,
  extendSegmentForRender,
  fullViewportBounds,
  middlePointHits,
  moveTwoPointLineAnchor,
  projectTwoPoints,
  twoPointAnchorHits,
  twoPointAnchorsWithMiddle,
  twoPointBounds,
} from "./lineGeometry";

const plugin: DrawingToolPlugin = {
  tool: "trendAngle",
  minPoints: 2,
  render(
    g: CanvasRenderingContext2D,
    d: Drawing,
    proj: Projector,
    selected: boolean,
  ) {
    const segment = projectTwoPoints(d, proj.toX, proj.toY);
    if (!segment) return;
    const rendered = extendSegmentForRender(segment, d.extend, proj);
    line(g, rendered.a.x, rendered.a.y, rendered.b.x, rendered.b.y);
    angleArc(g, segment.a.x, segment.a.y, segment.b.x, segment.b.y, d.color);
    const deg = angleDeg(segment.a.x, segment.a.y, segment.b.x, segment.b.y);
    g.save();
    g.font = canvasFont(d.fontSize ?? 12, { weight: 500 });
    g.fillStyle = d.color;
    g.textBaseline = "middle";
    g.fillText(`${deg.toFixed(2)}\u00B0`, segment.a.x + 34, segment.a.y - 6);
    g.restore();
    renderTwoPointLineParity(g, d, segment, rendered, selected, proj);
  },
  hitTest(
    d: Drawing,
    px: number,
    py: number,
    toX: HitTestProjector,
    toY: HitTestProjector,
  ): HitResult[] {
    const segment = projectTwoPoints(d, toX, toY);
    if (!segment) return [];
    return [
      ...twoPointAnchorHits(d, segment, px, py),
      ...middlePointHits(d, segment, px, py),
      ...extendBodyHits(d, segment, px, py),
    ];
  },
  getAnchors: twoPointAnchorsWithMiddle,
  movePoints: defaultMovePoints,
  moveAnchor: moveTwoPointLineAnchor,
  boundingBox(d: Drawing, toX: HitTestProjector, toY: HitTestProjector) {
    if (d.extend && d.extend !== "none") return fullViewportBounds();
    return twoPointBounds(projectTwoPoints(d, toX, toY), 40);
  },
};

registerTool(plugin);
