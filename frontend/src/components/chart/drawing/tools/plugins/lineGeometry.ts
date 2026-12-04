/**
 * Shared geometry helpers for TradingView-style line drawing tools.
 *
 * Line tools have three different geometry contracts:
 * - finite two-point segments: Trendline, Info line, Trend angle
 * - infinite/one-way extensions: Extended line, Ray
 * - axis-aligned one-point tools: Horizontal line/ray, Vertical line, Crossline
 *
 * Keeping those contracts here prevents each plugin from inventing slightly
 * different anchor, body hit-test, drag, and viewport-culling behavior.
 */
import type { Drawing, Point } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Anchor, DrawingHandleViewport } from "../ToolRegistry";
import { lineMidpointRadius } from "../../renderer/controlPoints";
import {
  HANDLE_RADIUS,
  TOL,
  defaultMove,
  defaultMoveAnchor,
  distToSegment,
  pointDist,
} from "../ToolRegistry";

export type XY = { x: number; y: number };
export type Segment = { a: XY; b: XY };

const HUGE_SPAN = 100000;

/** Snap a data-space endpoint to the nearest visual 45-degree increment. */
export function constrainPointTo45Degrees(
  anchor: Point,
  point: Point,
  toX: (time: number) => number | null,
  toY: (price: number) => number | null,
): Point {
  const ax = toX(anchor.time);
  const ay = toY(anchor.price);
  const px = toX(point.time);
  const py = toY(point.price);
  if (ax == null || ay == null || px == null || py == null) return point;
  const dx = px - ax;
  const dy = py - ay;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.0001) return point;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const sx = ax + Math.cos(angle) * distance;
  const sy = ay + Math.sin(angle) * distance;
  return {
    time: Math.abs(dx) < 0.0001
      ? anchor.time
      : anchor.time + (point.time - anchor.time) * ((sx - ax) / dx),
    price: Math.abs(dy) < 0.0001
      ? anchor.price
      : anchor.price + (point.price - anchor.price) * ((sy - ay) / dy),
  };
}

export function projectPoint(
  pt: Point,
  toX: (time: number) => number | null,
  toY: (price: number) => number | null,
): XY | null {
  const x = toX(pt.time);
  const y = toY(pt.price);
  return x == null || y == null ? null : { x, y };
}

export function projectOnePoint(
  d: Drawing,
  toX: (time: number) => number | null,
  toY: (price: number) => number | null,
): XY | null {
  const pt = d.points[0];
  return pt ? projectPoint(pt, toX, toY) : null;
}

export function projectTwoPoints(
  d: Drawing,
  toX: (time: number) => number | null,
  toY: (price: number) => number | null,
): Segment | null {
  const a = d.points[0] ? projectPoint(d.points[0], toX, toY) : null;
  const b = d.points[1] ? projectPoint(d.points[1], toX, toY) : null;
  return a && b ? { a, b } : null;
}

export function onePointAnchorHits(
  drawing: Drawing,
  pt: XY | null,
  px: number,
  py: number,
): HitResult[] {
  if (!pt) return [];
  const distance = pointDist(px, py, pt.x, pt.y);
  return distance <= HANDLE_RADIUS
    ? [{ drawing, target: "p1", anchorIndex: 0, distance }]
    : [];
}

export function twoPointAnchorHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
): HitResult[] {
  if (!segment) return [];
  const d1 = pointDist(px, py, segment.a.x, segment.a.y);
  const d2 = pointDist(px, py, segment.b.x, segment.b.y);
  const hits: HitResult[] = [];
  if (d1 <= HANDLE_RADIUS) {
    hits.push({ drawing, target: "p1", anchorIndex: 0, distance: d1 });
  }
  if (d2 <= HANDLE_RADIUS) {
    hits.push({ drawing, target: "p2", anchorIndex: 1, distance: d2 });
  }
  return hits;
}

export function onePointAnchors(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): Anchor[] {
  const pt = d.points[0];
  const projected = pt ? projectPoint(pt, toX, toY) : null;
  return [
    {
      index: 0,
      x: projected?.x ?? null,
      y: projected?.y ?? null,
      target: "p1",
    },
  ];
}

/**
 * One-point anchor painted as a rounded square.
 *
 * TradingView draws the vertical line's single tuner with `p.square = true`
 * (`VertLinePaneView`), so it must not fall back to the round line anchor used
 * by the other line tools.
 *
 * Its Y is the *pane middle* (`new Point(x, pane.height() / 2)` in TV), not the
 * drawing's price projection: the handle has to stay vertically centred and
 * must not drift when the price scale zooms. `viewport.height` carries the pane
 * height; without it (pure unit fixtures, adapter contract audit) the projected
 * anchor point is the fallback so the contract still returns a finite handle.
 */
export function onePointSquareAnchors(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  viewport?: DrawingHandleViewport,
): Anchor[] {
  const handlePoint = onePointHandlePoint(d, toX, toY, viewport);
  return [
    {
      index: 0,
      x: handlePoint?.x ?? null,
      y: handlePoint?.y ?? null,
      target: "p1",
      square: true,
    },
  ];
}

/**
 * Pixel position of a one-point tool's single handle: the pane middle when the
 * caller knows the pane height (TV `VertLinePaneView`), else the drawing's own
 * projected anchor point.
 */
export function onePointHandlePoint(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  viewport?: DrawingHandleViewport,
): XY | null {
  const projected = projectOnePoint(d, toX, toY);
  if (!projected) return null;
  return viewport ? { x: projected.x, y: viewport.height / 2 } : projected;
}

export function twoPointAnchors(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): Anchor[] {
  const a = d.points[0] ? projectPoint(d.points[0], toX, toY) : null;
  const b = d.points[1] ? projectPoint(d.points[1], toX, toY) : null;
  return [
    { index: 0, x: a?.x ?? null, y: a?.y ?? null, target: "p1" },
    { index: 1, x: b?.x ?? null, y: b?.y ?? null, target: "p2" },
  ];
}

// ---------------------------------------------------------------------------
// TradingView "Middle point" handle (two-point line tools)
// ---------------------------------------------------------------------------
//
// Reverse-engineered from the TradingView charting library our own repo ships
// (`tradingview源码/k-line-case-study-master/public/charting_library/bundles`):
//
//   * `LineSourcePaneView._updateImpl` computes
//     `_middlePoint = source.calcMiddlePoint(points[0], points[1])` and the base
//     `LineSource.calcMiddlePoint` is
//     `new Point((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)` — i.e. the *screen*
//     midpoint of the two projected anchors, not a plot/bar midpoint.
//   * `TrendLinePaneView._updateImpl` appends it as a `SelectionRenderer` point
//     with `hittestResult: HitTestResult.REGULAR` while the real anchors go
//     through `createLineAnchor(...)`, which sets `CHANGEPOINT`. REGULAR is the
//     same hit class a body click gets (`_tryStartChangingLineTool` only reacts
//     to CHANGEPOINT), so dragging the middle point *moves the whole line*; no
//     parallel line / channel object is created and nothing is re-selected.
//   * It is only visible while `properties().showMiddlePoint` is on
//     (`visible: (hovered || selected) && showMiddlePoint && areAnchorsVisible`),
//     and every two-point line tool ships `showMiddlePoint: !1` as its factory
//     default (`linetooltrendline`, `linetoolray`, `linetoolextended`,
//     `linetoolinfoline`, `linetooltrendangle`).
//
// Hence: the handle id follows the two real points (index 2 / target "p3"), it
// translates the drawing (`drag: "move"`) instead of moving a stored point, and
// it must not exist unless the drawing's "Middle point" setting is enabled.

/** Handle id of the middle point; the two real anchors keep ids 0 and 1. */
export const MIDDLE_ANCHOR_INDEX = 2;

/** Anchor target label for the middle point (never a stored point). */
export const MIDDLE_ANCHOR_TARGET = "p3";

/**
 * TradingView's "Middle point" checkbox. Strictly opt-in: absent means off,
 * which is the factory default for every two-point line tool.
 */
export function showsMiddlePoint(d: Drawing): boolean {
  return d.showMidpoint === true;
}

/** Screen-space midpoint of the segment (TV `calcMiddlePoint`). */
export function segmentMiddlePoint(segment: Segment): XY {
  return {
    x: (segment.a.x + segment.b.x) / 2,
    y: (segment.a.y + segment.b.y) / 2,
  };
}

/** Middle-point anchor, or nothing when the drawing has the setting off. */
export function middlePointAnchor(
  d: Drawing,
  segment: Segment | null,
): Anchor[] {
  if (!segment || !showsMiddlePoint(d)) return [];
  const mid = segmentMiddlePoint(segment);
  return [
    {
      index: MIDDLE_ANCHOR_INDEX,
      x: mid.x,
      y: mid.y,
      target: MIDDLE_ANCHOR_TARGET,
      drag: "move",
    },
  ];
}

/** Two anchors plus the optional TradingView middle point. */
export function twoPointAnchorsWithMiddle(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): Anchor[] {
  const segment = projectTwoPoints(d, toX, toY);
  return [
    ...twoPointAnchors(d, toX, toY).map((anchor) => ({ ...anchor, visualRadius: d.endpointRadius })),
    ...middlePointAnchor(d, segment).map((anchor) => ({
      ...anchor,
      visualRadius: lineMidpointRadius(d.midpointRadius, d.endpointRadius),
    })),
  ];
}

/**
 * Hit result for the middle point. Reported with the anchor identity so the
 * hover halo and cursor follow it, but flagged `drag: "move"` so the selection
 * session starts a translation instead of a single-point resize.
 */
export function middlePointHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
): HitResult[] {
  if (!segment || !showsMiddlePoint(drawing)) return [];
  const mid = segmentMiddlePoint(segment);
  const distance = pointDist(px, py, mid.x, mid.y);
  return distance <= HANDLE_RADIUS
    ? [
        {
          drawing,
          target: MIDDLE_ANCHOR_TARGET,
          anchorIndex: MIDDLE_ANCHOR_INDEX,
          distance,
          drag: "move",
        },
      ]
    : [];
}

/**
 * Translate a two-point line so its middle point follows the pointer.
 *
 * Both anchors receive the same delta, so the rendered line keeps its direction
 * and length (it stays parallel to where it started) — the outcome TradingView
 * produces when the middle point is dragged.
 */
export function translateLineToMiddlePoint(
  origPoints: Point[],
  pointer: Point,
): Point[] {
  const [first, second] = origPoints;
  if (!first || !second) return origPoints.map((pt) => ({ ...pt }));
  const dt = pointer.time - (first.time + second.time) / 2;
  const dp = pointer.price - (first.price + second.price) / 2;
  return origPoints.map((pt) => ({
    time: pt.time + dt,
    price: pt.price + dp,
  }));
}

/**
 * Middle-point drag for a two-point line tool: index 2 translates the line,
 * indices 0/1 keep the normal single-anchor behaviour.
 */
export function moveTwoPointLineAnchor(
  origPoints: Point[],
  index: number,
  pointer: Point,
): Point[] {
  if (index === MIDDLE_ANCHOR_INDEX) {
    return translateLineToMiddlePoint(origPoints, pointer);
  }
  return defaultMoveAnchor(origPoints, index, pointer);
}

function unitVector(segment: Segment): XY | null {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) return null;
  return { x: dx / len, y: dy / len };
}

function renderSpan(segment: Segment, proj: Projector): number {
  return (
    Math.max(
      proj.width,
      proj.height,
      Math.abs(segment.a.x),
      Math.abs(segment.a.y),
      Math.abs(segment.b.x),
      Math.abs(segment.b.y),
    ) + 2000
  );
}

export function finiteSegmentBodyHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
  tolerance = TOL,
): HitResult[] {
  if (!segment) return [];
  const distance = distToSegment(
    px,
    py,
    segment.a.x,
    segment.a.y,
    segment.b.x,
    segment.b.y,
  );
  return distance < tolerance ? [{ drawing, target: "body", distance }] : [];
}

export function raySegment(segment: Segment, span = HUGE_SPAN): Segment {
  const dir = unitVector(segment);
  if (!dir) return segment;
  return {
    a: segment.a,
    b: {
      x: segment.a.x + dir.x * span,
      y: segment.a.y + dir.y * span,
    },
  };
}

export function extendedLineSegment(segment: Segment, span = HUGE_SPAN): Segment {
  const dir = unitVector(segment);
  if (!dir) return segment;
  return {
    a: {
      x: segment.a.x - dir.x * span,
      y: segment.a.y - dir.y * span,
    },
    b: {
      x: segment.a.x + dir.x * span,
      y: segment.a.y + dir.y * span,
    },
  };
}

/**
 * Apply TradingView's "Extend" option to a finite two-point segment.
 *
 * `left` grows past the first anchor, `right` past the second, `both` in both
 * directions. A zero-length segment is returned untouched: there is no
 * direction to extend along. The renderer uses this to reach the pane edge;
 * hit testing uses {@link extendBodyHits} instead so it never depends on the
 * chosen span.
 */
export function extendSegment(
  segment: Segment,
  extend: Drawing["extend"],
  span = HUGE_SPAN,
): Segment {
  if (extend === "both") return extendedLineSegment(segment, span);
  if (extend === "right") return raySegment(segment, span);
  if (extend === "left") {
    const reversed = raySegment({ a: segment.b, b: segment.a }, span);
    return { a: reversed.b, b: reversed.a };
  }
  return segment;
}

export function rayRenderSegment(segment: Segment, proj: Projector): Segment {
  return raySegment(segment, renderSpan(segment, proj));
}

export function extendedRenderSegment(
  segment: Segment,
  proj: Projector,
): Segment {
  return extendedLineSegment(segment, renderSpan(segment, proj));
}

/** Viewport-sized variant of {@link extendSegment} for canvas rendering. */
export function extendSegmentForRender(
  segment: Segment,
  extend: Drawing["extend"],
  proj: Projector,
): Segment {
  return extendSegment(segment, extend, renderSpan(segment, proj));
}

export function rayBodyHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
): HitResult[] {
  return segment
    ? finiteSegmentBodyHits(drawing, raySegment(segment), px, py)
    : [];
}

export function extendedLineBodyHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
): HitResult[] {
  return segment
    ? finiteSegmentBodyHits(drawing, extendedLineSegment(segment), px, py)
    : [];
}

/** Distance from a point to the infinite line through `segment`. */
export function distToInfiniteLine(
  segment: Segment,
  px: number,
  py: number,
): number {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.0001) return pointDist(px, py, segment.a.x, segment.a.y);
  return Math.abs((px - segment.a.x) * dy - (py - segment.a.y) * dx) / length;
}

/** Distance from a point to the ray starting at `from` through `through`. */
export function distToRay(
  from: XY,
  through: XY,
  px: number,
  py: number,
): number {
  const dx = through.x - from.x;
  const dy = through.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 0.0001) return pointDist(px, py, from.x, from.y);
  const t = ((px - from.x) * dx + (py - from.y) * dy) / lengthSq;
  if (t <= 0) return pointDist(px, py, from.x, from.y);
  return Math.abs((px - from.x) * dy - (py - from.y) * dx) / Math.sqrt(lengthSq);
}

/**
 * Body hit for a two-point line that honours its `extend` option.
 *
 * Uses ray / infinite-line distances instead of a long synthetic segment, so
 * the result is independent of viewport size and of the arbitrary spans the
 * renderer uses to reach the pane edge.
 */
export function extendBodyHits(
  drawing: Drawing,
  segment: Segment | null,
  px: number,
  py: number,
): HitResult[] {
  if (!segment) return [];
  const extend = drawing.extend ?? "none";
  const distance =
    extend === "both"
      ? distToInfiniteLine(segment, px, py)
      : extend === "right"
        ? distToRay(segment.a, segment.b, px, py)
        : extend === "left"
          ? distToRay(segment.b, segment.a, px, py)
          : distToSegment(px, py, segment.a.x, segment.a.y, segment.b.x, segment.b.y);
  return distance < TOL ? [{ drawing, target: "body", distance }] : [];
}

export function horizontalLineBodyHits(
  drawing: Drawing,
  y: number | null,
  py: number,
): HitResult[] {
  if (y == null) return [];
  const distance = Math.abs(y - py);
  return distance < TOL ? [{ drawing, target: "body", distance }] : [];
}

export function horizontalRayBodyHits(
  drawing: Drawing,
  start: XY | null,
  px: number,
  py: number,
): HitResult[] {
  if (!start || px < start.x - TOL) return [];
  const distance = Math.abs(start.y - py);
  return distance < TOL ? [{ drawing, target: "body", distance }] : [];
}

export function verticalLineBodyHits(
  drawing: Drawing,
  x: number | null,
  px: number,
): HitResult[] {
  if (x == null) return [];
  const distance = Math.abs(x - px);
  return distance < TOL ? [{ drawing, target: "body", distance }] : [];
}

export function twoPointBounds(segment: Segment | null, pad = TOL) {
  if (!segment) return null;
  return {
    x: Math.min(segment.a.x, segment.b.x) - pad,
    y: Math.min(segment.a.y, segment.b.y) - pad,
    w: Math.abs(segment.b.x - segment.a.x) + pad * 2,
    h: Math.abs(segment.b.y - segment.a.y) + pad * 2,
  };
}

export function horizontalBounds(y: number | null) {
  if (y == null) return null;
  return { x: -HUGE_SPAN / 2, y: y - TOL, w: HUGE_SPAN, h: TOL * 2 };
}

export function horizontalRayBounds(start: XY | null) {
  if (!start) return null;
  return { x: start.x - TOL, y: start.y - TOL, w: HUGE_SPAN, h: TOL * 2 };
}

export function verticalBounds(x: number | null) {
  if (x == null) return null;
  return { x: x - TOL, y: -HUGE_SPAN / 2, w: TOL * 2, h: HUGE_SPAN };
}

/**
 * Dedicated pane-sized bounds for tools with no finite spatial extent
 * (ray, extended line, crossline, and a trend line with `extend`). Bounded and
 * finite so the spatial index, hit-test cheap reject and JSON contracts all
 * accept it without Infinity/NaN handling.
 */
export function fullViewportBounds() {
  return {
    x: -HUGE_SPAN / 2,
    y: -HUGE_SPAN / 2,
    w: HUGE_SPAN,
    h: HUGE_SPAN,
  };
}

export function moveHorizontalLine(
  origPoints: Point[],
  pointer: Point,
  dragStart: Point,
): Point[] {
  const priceDelta = pointer.price - dragStart.price;
  return origPoints.map((pt) => ({ ...pt, price: pt.price + priceDelta }));
}

export function moveHorizontalLineAnchor(
  origPoints: Point[],
  pointer: Point,
): Point[] {
  return origPoints.map((pt) => ({ ...pt, price: pointer.price }));
}

export function moveVerticalLine(
  origPoints: Point[],
  pointer: Point,
  dragStart: Point,
): Point[] {
  const timeDelta = pointer.time - dragStart.time;
  return origPoints.map((pt) => ({ ...pt, time: pt.time + timeDelta }));
}

export function moveVerticalLineAnchor(
  origPoints: Point[],
  pointer: Point,
): Point[] {
  return origPoints.map((pt) => ({ ...pt, time: pointer.time }));
}

export function moveDefaultLine(
  origPoints: Point[],
  pointer: Point,
  dragStart: Point,
): Point[] {
  return defaultMove(origPoints, pointer, dragStart);
}

export function moveDefaultLineAnchor(
  origPoints: Point[],
  index: number,
  pointer: Point,
): Point[] {
  return defaultMoveAnchor(origPoints, index, pointer);
}
