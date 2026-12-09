/**
 * Pitchfork family — geometry reverse-engineered from TradingView's live
 * charting library (LineToolPitchfork pane views, captured 2026-10-25).
 *
 * TradingView keeps one median line plus a symmetric pair of parallel rays per
 * configured level. The four menu variants only change where the median line
 * starts and how the two "handle" connectors are drawn:
 *
 * | Variant            | TV tool                    | median origin                     |
 * | ------------------ | -------------------------- | --------------------------------- |
 * | `standard`         | Pitchfork                  | A                                  |
 * | `schiff`           | Schiff pitchfork           | (A.time, mid(A.price, B.price))    |
 * | `modified-schiff`  | Modified Schiff pitchfork  | mid(A, B) in time and price        |
 * | `inside`           | Inside pitchfork           | mid(A, B) -> C                     |
 *
 * Every variant draws the B–C connector; Schiff, Modified Schiff and Inside also
 * draw the A–B connector. Parallel levels originate from the B–C midpoint, offset
 * by `± half(B–C) × coeff`, and always extend to the right.
 */
import type { Drawing, DrawingTool } from "@/types";
import { DEFAULT_CHANNEL_LEVELS } from "../../../../../types/drawing";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Projector } from "../../drawingRenderer";
import { TOL, defaultMovePoints, distToSegment, registerTool, type DrawingToolPlugin } from "../ToolRegistry";
import { canvasFont, handle, line } from "./shared";
import { fullViewportBounds, projectPoint, rayRenderSegment, raySegment, type Segment, type XY } from "./lineGeometry";

type ForkVariant = "standard" | "inside" | "schiff" | "modified-schiff";

interface ForkGeometry {
  anchors: [XY, XY, XY];
  /** Median line before the mandatory right extension. */
  median: Segment;
  /** Visible handle connectors (B–C always, plus A–B for the shifted variants). */
  connectors: Segment[];
  /** Symmetric parallel rays, one segment per enabled level and side. */
  levels: Array<{ segment: Segment; label: string; color?: string }>;
  /** Mirror pairs used for the translucent fill. */
  fillQuads: Array<[XY, XY, XY, XY]>;
  /** Median direction, used to stretch the fill to the viewport edge. */
  direction: XY;
}

function interpolate(a: XY, b: XY, ratio: number): XY {
  return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
}

function offset(point: XY, direction: XY): XY {
  return { x: point.x + direction.x, y: point.y + direction.y };
}

function geometry(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  variant: ForkVariant,
): ForkGeometry | null {
  const points = d.points.slice(0, 3).map((point) => projectPoint(point, toX, toY));
  if (points.some((point) => !point)) return null;
  const [a, b, c] = points as [XY, XY, XY];
  const midpoint = interpolate(b, c, 0.5);

  let medianStart: XY;
  let medianEnd: XY = midpoint;
  const connectors: Segment[] = [{ a: b, b: c }];
  switch (variant) {
    case "schiff":
      // TV draws the median from A's time at the A/B price midpoint.
      medianStart = { x: a.x, y: (a.y + b.y) / 2 };
      connectors.unshift({ a, b });
      break;
    case "modified-schiff":
      // TV draws the median from the A/B midpoint in both axes.
      medianStart = interpolate(a, b, 0.5);
      connectors.unshift({ a, b });
      break;
    case "inside":
      // TV's inside pitchfork draws the median from the A/B midpoint to C.
      medianStart = interpolate(a, b, 0.5);
      medianEnd = c;
      connectors.unshift({ a, b });
      break;
    default:
      medianStart = a;
      break;
  }

  const direction = { x: medianEnd.x - medianStart.x, y: medianEnd.y - medianStart.y };
  const halfSide = { x: (c.x - b.x) / 2, y: (c.y - b.y) / 2 };
  const configured = (d.channelLevels?.length ? d.channelLevels : DEFAULT_CHANNEL_LEVELS)
    .filter((level) => level.enabled && Number.isFinite(level.value))
    .slice()
    .sort((left, right) => left.value - right.value);

  const levels: ForkGeometry["levels"] = [];
  const fillQuads: ForkGeometry["fillQuads"] = [];
  for (const sign of [1, -1] as const) {
    let previous = 0;
    for (const level of configured) {
      const coeff = level.value;
      const origin = {
        x: midpoint.x + halfSide.x * coeff * sign,
        y: midpoint.y + halfSide.y * coeff * sign,
      };
      const previousOrigin = {
        x: midpoint.x + halfSide.x * previous * sign,
        y: midpoint.y + halfSide.y * previous * sign,
      };
      levels.push({
        segment: { a: origin, b: offset(origin, direction) },
        label: String(coeff),
        color: level.color,
      });
      fillQuads.push([
        previousOrigin,
        offset(previousOrigin, direction),
        offset(origin, direction),
        origin,
      ]);
      previous = coeff;
    }
  }

  return {
    anchors: [a, b, c],
    median: { a: medianStart, b: medianEnd },
    connectors,
    levels,
    fillQuads,
    direction,
  };
}

function extendLeft(d: Drawing): boolean {
  return d.extend === "both" || d.extend === "left";
}

function createPitchfork(tool: DrawingTool, variant: ForkVariant): DrawingToolPlugin {
  return {
    tool,
    minPoints: 3,
    maxPoints: 3,
    render(g: CanvasRenderingContext2D, d, proj: Projector, selected) {
      const fork = geometry(d, proj.toX, proj.toY, variant);
      if (!fork) return;
      const median = rayRenderSegment(fork.median, proj);
      const rendered = fork.levels.map((item) => ({ ...item, segment: rayRenderSegment(item.segment, proj) }));

      g.save();
      // TV fills the band between the median and each enabled level (both sides)
      // at transparency 80 => alpha 0.2 unless the user overrides it.
      if (d.channelBackground !== false && d.fillColor !== "transparent" && fork.fillQuads.length > 0) {
        const diagonal = Math.hypot(proj.width, proj.height) + 2000;
        const dirLength = Math.max(1, Math.hypot(fork.direction.x, fork.direction.y));
        const stretch = (diagonal * 4) / dirLength;
        g.fillStyle = d.fillColor || d.color;
        g.globalAlpha = d.opacity ?? 0.2;
        for (const [previousOrigin, , , origin] of fork.fillQuads) {
          const far = (point: XY) => ({
            x: point.x + fork.direction.x * stretch,
            y: point.y + fork.direction.y * stretch,
          });
          const corners = [previousOrigin, origin, far(origin), far(previousOrigin)];
          g.beginPath();
          g.moveTo(corners[0].x, corners[0].y);
          for (let index = 1; index < corners.length; index += 1) g.lineTo(corners[index].x, corners[index].y);
          g.closePath();
          g.fill();
        }
        g.globalAlpha = 1;
      }

      const useOneColor = d.fibUseOneColor === true;
      const medianColor = useOneColor ? d.color : (d.medianColor ?? d.color);
      g.strokeStyle = medianColor;
      for (const connector of fork.connectors) {
        line(g, connector.a.x, connector.a.y, connector.b.x, connector.b.y);
      }
      line(g, median.a.x, median.a.y, median.b.x, median.b.y);
      if (extendLeft(d)) {
        const left = raySegment({ a: median.b, b: median.a }, Math.max(proj.width, proj.height) + 2000);
        line(g, left.b.x, left.b.y, left.a.x, left.a.y);
      }
      g.font = canvasFont(d.fontSize ?? 14);
      for (const item of rendered) {
        const levelColor = useOneColor ? d.color : (item.color || d.color);
        g.strokeStyle = levelColor;
        line(g, item.segment.a.x, item.segment.a.y, item.segment.b.x, item.segment.b.y);
        if (extendLeft(d)) {
          const left = raySegment({ a: item.segment.b, b: item.segment.a }, Math.max(proj.width, proj.height) + 2000);
          line(g, left.b.x, left.b.y, left.a.x, left.a.y);
        }
        g.fillStyle = levelColor;
        if (d.showPriceLabels) g.fillText(item.label, item.segment.a.x + 4, item.segment.a.y - 4);
      }
      if (selected) fork.anchors.forEach((point) => handle(g, point.x, point.y, d.color));
      g.restore();
    },
    hitTest(d, px, py, toX, toY): HitResult[] {
      const fork = geometry(d, toX, toY, variant);
      if (!fork) return [];
      const anchors: HitResult[] = fork.anchors.flatMap((point, index) => {
        const distance = Math.hypot(px - point.x, py - point.y);
        return distance <= 24
          ? [{ drawing: d, target: index === 0 ? "p1" : index === 1 ? "p2" : "p3", anchorIndex: index, distance } as HitResult]
          : [];
      });
      const segments = [fork.median, ...fork.levels.map((item) => item.segment), ...fork.connectors];
      const distance = Math.min(
        ...segments.map((segment) => {
          const ray = raySegment(segment);
          return distToSegment(px, py, ray.a.x, ray.a.y, ray.b.x, ray.b.y);
        }),
      );
      return distance < TOL ? [...anchors, { drawing: d, target: "body", distance }] : anchors;
    },
    movePoints: defaultMovePoints,
    boundingBox() {
      return fullViewportBounds();
    },
  };
}

registerTool(createPitchfork("pitchfork", "standard"));
registerTool(createPitchfork("insidePitchfork", "inside"));
registerTool(createPitchfork("schiffPitchfork", "schiff"));
registerTool(createPitchfork("modifiedSchiffPitchfork", "modified-schiff"));
