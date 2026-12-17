import type { Drawing } from "@/types";
import type { HitTestProjector } from "../../hittest/HitTestEngine";
import { regressionChannel } from "../../data/dataDrivenGeometry";
import { TOL, defaultGetAnchors, defaultMovePoints, distToRect, type DrawingToolPlugin } from "../ToolRegistry";
import { raySegment, type Segment } from "./lineGeometry";
import { anchorHits, boxOf, bodyHits, drawPath, mappedSeries, segmentFrom, snapshot, type XY } from "./dataDrivenToolHelpers";
import { canvasFont, handle } from "./shared";

export interface RegressionTrendProjectedGeometry {
  base: Segment | null;
  upper: Segment | null;
  lower: Segment | null;
  pearson: {
    text: string;
    x: number;
    y: number;
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null;
  anchorPoints: XY[];
}

/** One projection is consumed by Regression Trend render, hit-test, and bounds. */
export function projectRegressionTrendGeometry(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): RegressionTrendProjectedGeometry {
  const data = snapshot(d);
  const regression = regressionChannel(data, d);
  const rawBase = segmentFrom(
    mappedSeries(
      d,
      regression.values,
      toX,
      toY,
      false,
      "current-anchor-range",
    ),
  );
  const rawUpper = segmentFrom(
    mappedSeries(
      d,
      regression.upperValues,
      toX,
      toY,
      false,
      "current-anchor-range",
    ),
  );
  const rawLower = segmentFrom(
    mappedSeries(
      d,
      regression.lowerValues,
      toX,
      toY,
      false,
      "current-anchor-range",
    ),
  );
  const extend = (segment: Segment | null) =>
    segment && regression.config.regressionExtendLines
      // TradingView's Regression Trend "Extend lines" extends from the last
      // chronological sample to the right, not in both directions.
      ? raySegment(segment)
      : segment;
  const labelText = `R ${regression.correlation.toFixed(2)}`;
  const labelWidth = labelText.length * 7;
  const labelX = rawBase?.a.x ?? 0;
  const labelY = (rawBase?.a.y ?? 0) - 8;
  // Regression handles are time-only. Their vertical position follows the
  // calculated base line instead of the arbitrary pointer price captured when
  // the two time anchors were placed.
  const anchorPoints = rawBase
    ? d.points[1]?.time < d.points[0].time
      // Keep hit target p1 attached to point[0] even though the source values
      // are always rendered in chronological order.
      ? [rawBase.b, rawBase.a]
      : [rawBase.a, rawBase.b]
    : [];
  return {
    base: regression.config.regressionShowBaseLine ? extend(rawBase) : null,
    upper:
      regression.config.regressionUseUpperDeviation &&
      regression.config.regressionShowUpperLine
        ? extend(rawUpper)
        : null,
    lower:
      regression.config.regressionUseLowerDeviation &&
      regression.config.regressionShowLowerLine
        ? extend(rawLower)
        : null,
    pearson:
      regression.config.regressionShowPearsonR && rawBase
        ? {
            text: labelText,
            x: labelX,
            y: labelY,
            left: labelX,
            top: labelY - 12,
            right: labelX + labelWidth,
            bottom: labelY + 2,
          }
        : null,
    anchorPoints,
  };
}

const regressionTrendTool: DrawingToolPlugin = {
  tool: "regressionTrend",
  minPoints: 2,
  render(g, d, proj, selected) {
    const geometry = projectRegressionTrendGeometry(d, proj.toX, proj.toY);
    g.save();
    if (geometry.upper && geometry.lower && d.channelBackground !== false && d.fillColor !== "transparent") {
      g.fillStyle = d.fillColor || d.color;
      g.globalAlpha = d.opacity ?? 0.12;
      g.beginPath();
      g.moveTo(geometry.upper.a.x, geometry.upper.a.y);
      g.lineTo(geometry.upper.b.x, geometry.upper.b.y);
      g.lineTo(geometry.lower.b.x, geometry.lower.b.y);
      g.lineTo(geometry.lower.a.x, geometry.lower.a.y);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    }
    g.strokeStyle = d.color;
    g.lineWidth = d.lineWidth;
    if (geometry.base) drawPath(g, [geometry.base.a, geometry.base.b]);
    g.globalAlpha = 0.55;
    if (geometry.upper) drawPath(g, [geometry.upper.a, geometry.upper.b]);
    if (geometry.lower) drawPath(g, [geometry.lower.a, geometry.lower.b]);
    g.globalAlpha = 1;
    if (geometry.pearson) {
      g.font = canvasFont(11);
      g.fillStyle = d.textColor || d.color;
      g.fillText(
        geometry.pearson.text,
        geometry.pearson.x,
        geometry.pearson.y,
      );
    }
    if (selected) {
      for (const point of geometry.anchorPoints) {
        handle(g, point.x, point.y, d.color);
      }
    }
    g.restore();
  },
  hitTest(d, px, py, toX, toY) {
    const geometry = projectRegressionTrendGeometry(d, toX, toY);
    const pearsonDistance = geometry.pearson
      ? distToRect(
          px,
          py,
          geometry.pearson.left,
          geometry.pearson.top,
          geometry.pearson.right,
          geometry.pearson.bottom,
        )
      : Infinity;
    const regressionAnchorHits = geometry.anchorPoints.flatMap((point, index) => {
      const distance = Math.hypot(px - point.x, py - point.y);
      return distance <= 24
        ? [{
            drawing: d,
            target: index === 0 ? "p1" as const : "p2" as const,
            anchorIndex: index,
            distance,
          }]
        : [];
    });
    return [
      ...regressionAnchorHits,
      ...(geometry.base
        ? bodyHits(d, [geometry.base.a, geometry.base.b], px, py)
        : []),
      ...(geometry.upper
        ? bodyHits(d, [geometry.upper.a, geometry.upper.b], px, py)
        : []),
      ...(geometry.lower
        ? bodyHits(d, [geometry.lower.a, geometry.lower.b], px, py)
        : []),
      ...(pearsonDistance <= TOL
        ? [{ drawing: d, target: "body" as const, distance: pearsonDistance }]
        : []),
    ];
  },
  movePoints: defaultMovePoints,
  // The rendered handles sit on the regression base line (the price is derived
  // from the samples), so they must also be the interactive handles. Otherwise
  // the visible control point and the draggable / hovered target differ in Y.
  getAnchors(d, toX, toY) {
    const geometry = projectRegressionTrendGeometry(d, toX, toY);
    // Before the first data sample is attached there is no regression line to
    // pin the handles to; fall back to the raw anchors so a fresh drawing stays
    // draggable.
    if (geometry.anchorPoints.length === 0) return defaultGetAnchors(d, toX, toY);
    return geometry.anchorPoints.map((point, index) => ({
      index,
      x: point.x,
      y: point.y,
      target: index === 0 ? ("p1" as const) : ("p2" as const),
    }));
  },
  moveAnchor(origPoints, index, pointer) {
    if (index < 0 || index >= origPoints.length) return origPoints;
    return origPoints.map((point, pointIndex) =>
      pointIndex === index
        ? { ...point, time: pointer.time, price: pointer.price }
        : { ...point },
    );
  },
  boundingBox(d, toX, toY) {
    const geometry = projectRegressionTrendGeometry(d, toX, toY);
    const linePoints = [geometry.base, geometry.upper, geometry.lower].flatMap(
      (segment) => (segment ? [segment.a, segment.b] : []),
    );
    const labelPoints = geometry.pearson
      ? [
          { x: geometry.pearson.left, y: geometry.pearson.top },
          { x: geometry.pearson.right, y: geometry.pearson.bottom },
        ]
      : [];
    return boxOf([...linePoints, ...labelPoints, ...geometry.anchorPoints]);
  },
};


export { regressionTrendTool };
