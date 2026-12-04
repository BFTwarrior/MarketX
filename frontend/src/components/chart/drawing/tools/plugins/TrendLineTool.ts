/**
 * TrendLineTool - finite two-point trend line.
 *
 * TradingView's "Extend" option makes the trend line behave like a ray or an
 * infinite line without moving its anchors: rendering reaches the pane edge,
 * hit testing uses ray/infinite-line distances (no synthetic span), and the
 * spatial bounds use the same pane-sized convention as Ray / Extended line.
 * Handles, text, labels and stats stay on the two anchors the user placed.
 */
import type { Drawing } from "@/types";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Projector } from "../../drawingRenderer";
import {
  type DrawingToolPlugin,
  registerTool,
  defaultMovePoints,
} from "../ToolRegistry";
import { renderTwoPointLineParity, strokeTwoPointLine } from "./lineParity";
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
  tool: "trendline",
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
    strokeTwoPointLine(g, d, segment, rendered, selected, proj);
    // Anchors stay put even when the body extends past them.
    renderTwoPointLineParity(g, d, segment, segment, selected, proj);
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
  // TradingView's Middle point is the third handle (index 2) and translates the
  // line instead of moving a stored point; anchor 2 is harmless when the
  // drawing's Middle point setting is off because the anchor list is then the
  // plain p1/p2 pair.
  getAnchors: twoPointAnchorsWithMiddle,
  movePoints: defaultMovePoints,
  moveAnchor: moveTwoPointLineAnchor,
  boundingBox(d: Drawing, toX: HitTestProjector, toY: HitTestProjector) {
    // Extended lines have no finite spatial extent. Use the same dedicated
    // pane-sized bounds as Ray / Extended line so the spatial index and the
    // hit-test cheap reject never cull the visible extension.
    if (d.extend && d.extend !== "none") return fullViewportBounds();
    return twoPointBounds(projectTwoPoints(d, toX, toY));
  },
};

registerTool(plugin);
