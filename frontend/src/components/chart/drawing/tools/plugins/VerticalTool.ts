/**
 * VerticalLineTool - renders and hit-tests a vertical time line.
 *
 * TradingView's vertical line owns exactly one handle, and it is not the stored
 * point: `VertLinePaneView._updateImpl` (bundles/lt-pane-views) appends
 *
 *   `const p = new Point(this._points[0].x, pane.height() / 2); p.data = 0;
 *    p.square = true; createLineAnchor({ points: [p],
 *    pointsCursorType: [PaneCursorType.HorizontalResize] })`
 *
 * i.e. a *rounded-square* anchor on the line at the vertical middle of the
 * pane, dragged horizontally (time only). We keep the square handle shape and
 * the "time only" drag, but place it at the projected Y of the drawing's own
 * anchor point: the adapter contract hands plugins pixel projectors, not the
 * pane height, and our other axis tools (horizontal / crossline) use the same
 * convention.
 */
import type { Drawing } from "@/types";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Projector } from "../../drawingRenderer";
import {
  type DrawingHandleViewport,
  type DrawingToolPlugin,
  registerTool,
  defaultMovePoints,
} from "../ToolRegistry";
import { line, renderLineText, squareHandle } from "./shared";
import { drawTimeAxisLabel } from "./axisLabels";
import {
  moveVerticalLine,
  moveVerticalLineAnchor,
  onePointAnchorHits,
  onePointHandlePoint,
  onePointSquareAnchors,
  verticalBounds,
  verticalLineBodyHits,
} from "./lineGeometry";

const plugin: DrawingToolPlugin = {
  tool: "vertical",
  minPoints: 1,
  render(
    g: CanvasRenderingContext2D,
    d: Drawing,
    proj: Projector,
    selected: boolean,
  ) {
    const x = proj.toX(d.points[0].time);
    if (x == null) return;
    line(g, x, 0, x, proj.height);
    // Keep the attached text on the same projected geometry as the axis line.
    // The DOM overlay targets the time badge for editing; this canvas label is
    // what remains visible after the editor is committed.
    renderLineText(g, d, x, 0, x, proj.height, selected, proj.language);
    if (d.showTimeLabel !== false) drawTimeAxisLabel(g, d, proj, x);
    // TV paints the vertical line's single handle as a rounded square sitting at
    // the pane's vertical middle (`VertLinePaneView`: `pane.height() / 2`), so it
    // stays centred instead of following the price scale.
    if (selected) {
      squareHandle(g, x, (proj.paneHeight ?? proj.height) / 2, d.color);
    }
  },
  hitTest(
    d: Drawing,
    px: number,
    py: number,
    toX: HitTestProjector,
    toY: HitTestProjector,
    viewport?: DrawingHandleViewport,
  ): HitResult[] {
    const x = toX(d.points[0].time);
    return [
      ...onePointAnchorHits(d, onePointHandlePoint(d, toX, toY, viewport), px, py),
      ...verticalLineBodyHits(d, x, px),
    ];
  },
  move: (orig, pointer, dragStart) =>
    moveVerticalLine(orig, pointer, dragStart),
  moveAnchor: (orig, _index, pointer) =>
    moveVerticalLineAnchor(orig, pointer),
  movePoints: defaultMovePoints,
  getAnchors: onePointSquareAnchors,
  boundingBox(d: Drawing, toX: HitTestProjector, _toY: HitTestProjector) {
    return verticalBounds(toX(d.points[0].time));
  },
};

registerTool(plugin);
