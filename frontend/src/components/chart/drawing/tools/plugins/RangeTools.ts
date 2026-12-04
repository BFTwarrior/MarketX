/** Phase 8 Wave A measurement-range family. */
import type { Drawing, DrawingTool } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import {
  TOL,
  defaultMovePoints,
  distToRect,
  distToSegment,
  registerTool,
  type DrawingToolPlugin,
} from "../ToolRegistry";
import { chip, handle, renderShapeText } from "./shared";
import { projectTwoPoints, twoPointAnchors, twoPointAnchorHits } from "./lineGeometry";
import { DEFAULT_RANGE_STATS_BY_TOOL, RANGE_STATS_BY_TOOL, lineStatItems } from "./lineStats";

type RangeKind = "price" | "date" | "both";
const EXTENDED_RANGE_SPAN = 100_000;

function bounds(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  kind: RangeKind,
  viewport?: { left: number; right: number; top: number; bottom: number },
) {
  const segment = projectTwoPoints(d, toX, toY);
  if (!segment) return null;
  let left = Math.min(segment.a.x, segment.b.x);
  let right = Math.max(segment.a.x, segment.b.x);
  if (kind === "price") {
    if (d.extend === "left" || d.extend === "both") {
      left = viewport?.left ?? -EXTENDED_RANGE_SPAN;
    }
    if (d.extend === "right" || d.extend === "both") {
      right = viewport?.right ?? EXTENDED_RANGE_SPAN;
    }
  }
  let top = Math.min(segment.a.y, segment.b.y);
  let bottom = Math.max(segment.a.y, segment.b.y);
  if (kind === "date") {
    if (d.extend === "left" || d.extend === "both") top = viewport?.top ?? -EXTENDED_RANGE_SPAN;
    if (d.extend === "right" || d.extend === "both") bottom = viewport?.bottom ?? EXTENDED_RANGE_SPAN;
  }
  return { segment, left, right, top, bottom, width: right - left, height: bottom - top };
}

function rangeLabel(d: Drawing, proj: Projector, segment: NonNullable<ReturnType<typeof projectTwoPoints>>) {
  const allowed = RANGE_STATS_BY_TOOL[d.tool as keyof typeof RANGE_STATS_BY_TOOL];
  const defaults = DEFAULT_RANGE_STATS_BY_TOOL[d.tool as keyof typeof DEFAULT_RANGE_STATS_BY_TOOL];
  const selected = d.lineStats ?? (d.showStats === false ? [] : defaults ?? []);
  const allowedSet = new Set<string>(allowed ?? []);
  const drawing = { ...d, lineStats: selected.filter((id) => allowedSet.has(id)) };
  return lineStatItems(drawing, { a: segment.a, b: segment.b }, proj)
    .map((item) => item.text)
    .join(" · ");
}

function createRangeTool(tool: DrawingTool, kind: RangeKind): DrawingToolPlugin {
  return {
    tool,
    minPoints: 2,
    render(g: CanvasRenderingContext2D, d: Drawing, proj: Projector, selected: boolean) {
      const box = bounds(d, proj.toX, proj.toY, kind, {
        left: 0,
        right: proj.width,
        top: 0,
        bottom: proj.height,
      });
      if (!box) return;
      const { left, right, top, bottom } = box;
      g.save();
      if (d.fillColor !== "transparent") {
        g.fillStyle = d.fillColor || d.color;
        g.globalAlpha = d.opacity ?? 0.12;
        g.fillRect(left, top, Math.max(1, right - left), Math.max(1, bottom - top));
      }
      g.globalAlpha = 1;
      g.strokeStyle = d.color;
      g.lineWidth = d.lineWidth;
      if (kind !== "date") {
        g.beginPath();
        g.moveTo(left, top); g.lineTo(right, top);
        g.moveTo(left, bottom); g.lineTo(right, bottom);
        g.stroke();
      }
      if (kind !== "price") {
        g.beginPath();
        g.moveTo(left, top); g.lineTo(left, bottom);
        g.moveTo(right, top); g.lineTo(right, bottom);
        g.stroke();
      }
      const stats = rangeLabel(d, proj, box.segment);
      if (stats) {
        chip(
          g,
          stats,
          left + 4,
          Math.max(2, top - 20),
          d.statsLabelBackgroundColor ?? d.color,
          d.statsLabelBackgroundOpacity ?? 0.9,
          4,
          {
            fontSize: d.statsLabelFontSize ?? 11,
            textColor: d.statsLabelTextColor ?? "#ffffff",
            textOpacity: d.statsLabelOpacity ?? 1,
            background: d.statsLabelBackground !== false,
          },
        );
      }
      renderShapeText(g, d, left, top, right - left, bottom - top);
      if (selected) {
        handle(g, box.segment.a.x, box.segment.a.y, d.color);
        handle(g, box.segment.b.x, box.segment.b.y, d.color);
      }
      g.restore();
    },
    hitTest(d, px, py, toX, toY): HitResult[] {
      const box = bounds(d, toX, toY, kind);
      if (!box) return [];
      const anchors = twoPointAnchorHits(d, box.segment, px, py);
      const filled =
        d.fillColor !== "transparent" && (d.opacity ?? 0.12) > 0;
      const inside =
        px >= box.left - TOL && px <= box.right + TOL &&
        py >= box.top - TOL && py <= box.bottom + TOL;
      if (filled && inside) {
        return [...anchors, { drawing: d, target: "body", distance: 1 }];
      }
      const strokeDistance = kind === "price"
        ? Math.min(
            distToSegment(px, py, box.left, box.top, box.right, box.top),
            distToSegment(px, py, box.left, box.bottom, box.right, box.bottom),
          )
        : kind === "date"
          ? Math.min(
              distToSegment(px, py, box.left, box.top, box.left, box.bottom),
              distToSegment(px, py, box.right, box.top, box.right, box.bottom),
            )
          : distToRect(px, py, box.left, box.top, box.right, box.bottom);
      return strokeDistance <= TOL
        ? [...anchors, { drawing: d, target: "body", distance: strokeDistance }]
        : anchors;
    },
    movePoints: defaultMovePoints,
    getAnchors: twoPointAnchors,
    boundingBox(d, toX, toY) {
      const box = bounds(d, toX, toY, kind);
      return box ? { x: box.left - 24, y: box.top - 24, w: box.width + 48, h: box.height + 48 } : null;
    },
  };
}

registerTool(createRangeTool("priceRange", "price"));
registerTool(createRangeTool("dateRange", "date"));
registerTool(createRangeTool("datePriceRange", "both"));
