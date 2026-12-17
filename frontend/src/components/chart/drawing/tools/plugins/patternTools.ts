import type { Drawing, DrawingDataSample } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import { TOL, defaultMovePoints, distToRect, distToSegment, type DrawingToolPlugin } from "../ToolRegistry";
import { projectTwoPoints } from "./lineGeometry";
import { type XY, anchors, anchorHits, boxOf, bodyHits, drawPath, snapshot } from "./dataDrivenToolHelpers";

export interface PatternPoint extends XY {
  open: number;
  high: number;
  low: number;
  close: number;
  hl2: number;
  sample: DrawingDataSample;
}

export function normalizedPattern(
  drawing: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): PatternPoint[] {
  const data = snapshot(drawing);
  const segment = projectTwoPoints(drawing, toX, toY);
  if (!data.length || !segment) return [];

  const low = Math.min(...data.map((sample) => sample.low));
  const high = Math.max(...data.map((sample) => sample.high));
  const span = Math.max(high - low, Number.EPSILON);
  return data.map((sample, index) => {
    let ratio = data.length === 1 ? 0 : index / (data.length - 1);
    if (drawing.barsPatternMirrored) ratio = 1 - ratio;
    const x = segment.a.x + (segment.b.x - segment.a.x) * ratio;
    const mapPrice = (price: number) => {
      const fraction = (price - low) / span;
      const verticalRatio = drawing.barsPatternFlipped ? fraction : 1 - fraction;
      return segment.a.y + (segment.b.y - segment.a.y) * verticalRatio;
    };
    return {
      x,
      y: mapPrice(sample.close),
      open: mapPrice(sample.open),
      high: mapPrice(sample.high),
      low: mapPrice(sample.low),
      close: mapPrice(sample.close),
      hl2: mapPrice((sample.high + sample.low) / 2),
      sample,
    };
  });
}

export interface GhostFeedCandleGeometry {
  x: number;
  open: number;
  high: number;
  low: number;
  close: number;
  bodyWidth: number;
  up: boolean;
}

function ghostFeedBodyGeometry(candle: GhostFeedCandleGeometry) {
  const top = Math.min(candle.open, candle.close);
  return { top, height: Math.max(1, Math.abs(candle.close - candle.open)) };
}

/**
 * Project the captured OHLC sequence as Ghost Feed candles. TradingView exposes
 * Avg HL and Variance in minimum ticks. New Ghost Feed snapshots persist the
 * symbol tick size; only legacy snapshots without it use a shape-preserving
 * fallback because their original symbol precision is no longer recoverable.
 */
export function ghostFeedCandleGeometry(
  drawing: Drawing,
  projector: Pick<Projector, "toX" | "toY">,
): GhostFeedCandleGeometry[] {
  const points = normalizedPattern(drawing, projector.toX, projector.toY);
  if (!points.length) return [];
  const averageSourceRange = points.reduce(
    (sum, point) => sum + Math.abs(point.high - point.low), 0,
  ) / points.length;
  const averageRawRange = points.reduce(
    (sum, point) => sum + Math.max(0, point.sample.high - point.sample.low), 0,
  ) / points.length;
  const anchors = drawing.points.slice(0, 2);
  const anchorY1 = anchors[0] ? projector.toY(anchors[0].price) : null;
  const anchorY2 = anchors[1] ? projector.toY(anchors[1].price) : null;
  const anchorPriceDelta = anchors[0] && anchors[1]
    ? Math.abs(anchors[1].price - anchors[0].price)
    : 0;
  const measuredPixelPerPrice = anchorY1 != null && anchorY2 != null && anchorPriceDelta > 0
    ? Math.abs(anchorY2 - anchorY1) / anchorPriceDelta
    : 0;
  const capturedTickSize = drawing.dataSnapshot?.tickSize;
  const hasCapturedTickSize = Number.isFinite(capturedTickSize) && Number(capturedTickSize) > 0;
  // Older snapshots did not persist symbol precision. Preserve their projected
  // source range where anchor scale is available; for horizontal anchors infer
  // the default 20-tick scale from source OHLC instead of inventing a 1.0 tick.
  const legacyTickSize = averageSourceRange > 0 && measuredPixelPerPrice > 0
    ? averageSourceRange / (20 * measuredPixelPerPrice)
    : averageRawRange > 0
      ? averageRawRange / 20
      : anchorPriceDelta > 0 ? anchorPriceDelta / 20 : 0;
  const tickSize = hasCapturedTickSize ? Number(capturedTickSize) : legacyTickSize;
  const referencePrice = anchors[0]?.price ?? points[0].sample.close;
  const referenceY = projector.toY(referencePrice);
  const tickY = projector.toY(referencePrice + tickSize);
  const tickPixels = referenceY != null && tickY != null ? Math.abs(tickY - referenceY) : 0;
  const projectedPixelPerPrice = Number.isFinite(tickPixels) && tickPixels > 0
    ? tickPixels / tickSize
    : 0;
  const fallbackPixelPerPrice = averageRawRange > 0
    ? averageSourceRange / averageRawRange
    : 1;
  // Price scales may be nonlinear (log, percent, indexed). Use the local
  // projected tick height at the anchor before considering a span average.
  const pixelPerPrice = projectedPixelPerPrice > 0
    ? projectedPixelPerPrice
    : Number.isFinite(measuredPixelPerPrice) && measuredPixelPerPrice > 0
      ? measuredPixelPerPrice
      : fallbackPixelPerPrice;
  const averageHL = Math.max(0, Math.min(100_000, drawing.ghostFeedAverageHL ?? 20));
  const variance = Math.max(0, Math.min(100_000, drawing.ghostFeedVariance ?? 50));
  const targetAverageRange = averageHL * tickSize * pixelPerPrice;
  const rangeScale = averageSourceRange > 0 ? targetAverageRange / averageSourceRange : 0;
  const barSpacing = points.length > 1
    ? Math.abs(points.at(-1)!.x - points[0].x) / (points.length - 1)
    : Math.max(1, Math.abs(projector.toX(anchors[1]?.time ?? anchors[0]?.time ?? 0) ?? 1));
  // Variance controls the space left between adjacent simulated bodies. Convert
  // its tick distance with the same local price scale used by Avg HL.
  const gap = Math.min(Math.max(0, barSpacing - 1), variance * tickSize * pixelPerPrice);
  const bodyWidth = Math.max(1, barSpacing - gap);

  return points.map((point) => {
    const center = (point.high + point.low) / 2;
    const scaled = (value: number) => center + (value - center) * rangeScale;
    return {
      x: point.x,
      open: scaled(point.open),
      high: averageSourceRange > 0 ? scaled(point.high) : center - targetAverageRange / 2,
      low: averageSourceRange > 0 ? scaled(point.low) : center + targetAverageRange / 2,
      close: scaled(point.close),
      bodyWidth,
      up: point.sample.close >= point.sample.open,
    };
  });
}

function barBodyWidth(points: readonly XY[]) {
  return points.length
    ? Math.max(1, Math.abs((points.at(-1)!.x - points[0].x) / points.length) * 0.35)
    : 1;
}

function barsPatternLineY(point: PatternPoint, mode: NonNullable<Drawing["barsPatternMode"]>) {
  switch (mode) {
    case 3: return point.open;
    case 4: return point.high;
    case 5: return point.low;
    case 6: return point.hl2;
    case 1:
    default: return point.close;
  }
}

function barsPatternSegments(points: readonly PatternPoint[], width: number, mode: number) {
  return points.flatMap((point) => mode === 2
    ? [
        [point.x, point.high, point.x, point.low],
        [point.x - width, point.open, point.x, point.open],
        [point.x, point.close, point.x + width, point.close],
      ] as const
    : [[point.x, point.high, point.x, point.low]] as const);
}

function barsPatternHits(
  drawing: Drawing,
  points: readonly PatternPoint[],
  px: number,
  py: number,
): HitResult[] {
  const width = barBodyWidth(points);
  const distance = Math.min(
    ...barsPatternSegments(points, width, drawing.barsPatternMode ?? 0).map(([x1, y1, x2, y2]) =>
      distToSegment(px, py, x1, y1, x2, y2),
    ),
    Infinity,
  );
  return distance <= TOL ? [{ drawing, target: "body", distance }] : [];
}

function renderPatternTool(
  tool: "barsPattern" | "ghostFeed",
  context: CanvasRenderingContext2D,
  drawing: Drawing,
  projector: Projector,
  selected: boolean,
) {
  const ghost = tool === "ghostFeed";
  const points = normalizedPattern(drawing, projector.toX, projector.toY);
  if (!points.length) return;
  context.save();
  context.strokeStyle = drawing.color;
  context.lineWidth = drawing.lineWidth;
  if (ghost) {
    const candles = ghostFeedCandleGeometry(drawing, projector);
    context.setLineDash([]);
    context.globalAlpha = 1 - (drawing.ghostFeedTransparency ?? 50) / 100;
    for (const candle of candles) {
      const fill = candle.up
        ? drawing.ghostFeedUpColor ?? "#ACE5DC"
        : drawing.ghostFeedDownColor ?? "#FAA1A4";
      const border = candle.up
        ? drawing.ghostFeedBorderUpColor ?? "#089981"
        : drawing.ghostFeedBorderDownColor ?? "#F23645";
      const { top: bodyTop, height: bodyHeight } = ghostFeedBodyGeometry(candle);
      if (drawing.ghostFeedDrawWick !== false) {
        context.beginPath();
        context.strokeStyle = drawing.ghostFeedWickColor ?? "#808080";
        context.lineWidth = 1;
        context.moveTo(candle.x, Math.min(candle.high, candle.low));
        context.lineTo(candle.x, Math.max(candle.high, candle.low));
        context.stroke();
      }
      context.fillStyle = fill;
      context.fillRect(candle.x - candle.bodyWidth / 2, bodyTop, candle.bodyWidth, bodyHeight);
      if (drawing.ghostFeedDrawBorder !== false) {
        context.strokeStyle = border;
        context.lineWidth = 1;
        context.strokeRect(candle.x - candle.bodyWidth / 2, bodyTop, candle.bodyWidth, bodyHeight);
      }
    }
  } else {
    context.globalAlpha = drawing.opacity ?? 1;
    context.setLineDash([]);
    const mode = drawing.barsPatternMode ?? 0;
    if ([1, 3, 4, 5, 6].includes(mode)) {
      drawPath(context, points.map((point) => ({
        x: point.x,
        y: barsPatternLineY(point, mode as NonNullable<Drawing["barsPatternMode"]>),
      })));
    } else {
      const width = barBodyWidth(points);
      for (const [x1, y1, x2, y2] of barsPatternSegments(points, width, mode)) {
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
      }
    }
  }
  context.globalAlpha = 1;
  anchors(context, drawing, projector, selected);
  context.restore();
}

function hitTestPatternTool(
  tool: "barsPattern" | "ghostFeed",
  drawing: Drawing,
  px: number,
  py: number,
  toX: HitTestProjector,
  toY: HitTestProjector,
): HitResult[] {
  const ghost = tool === "ghostFeed";
  const points = normalizedPattern(drawing, toX, toY);
  const mode = drawing.barsPatternMode ?? 0;
  const bodyHitsResult = ghost
    ? ghostFeedCandleGeometry(drawing, { toX, toY }).flatMap((candle) => {
        const { top: bodyTop, height: bodyHeight } = ghostFeedBodyGeometry(candle);
        const bodyDistance = distToRect(
          px,
          py,
          candle.x - candle.bodyWidth / 2,
          bodyTop,
          candle.x + candle.bodyWidth / 2,
          bodyTop + bodyHeight,
        );
        const wickDistance = drawing.ghostFeedDrawWick === false
          ? Infinity
          : distToSegment(
              px,
              py,
              candle.x,
              Math.min(candle.high, candle.low),
              candle.x,
              Math.max(candle.high, candle.low),
            );
        const distance = Math.min(bodyDistance, wickDistance);
        return distance <= TOL ? [{ drawing, target: "body" as const, distance }] : [];
      })
    : ![1, 3, 4, 5, 6].includes(mode)
    ? barsPatternHits(drawing, points, px, py)
    : bodyHits(
        drawing,
        points.map((point) => ({
          x: point.x,
          y: barsPatternLineY(point, mode as NonNullable<Drawing["barsPatternMode"]>),
        })),
        px,
        py,
      );
  return [...anchorHits(drawing, px, py, toX, toY), ...bodyHitsResult];
}

function boundingBoxPatternTool(
  tool: "barsPattern" | "ghostFeed",
  drawing: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
) {
  const ghost = tool === "ghostFeed";
  const points = normalizedPattern(drawing, toX, toY);
  const mode = drawing.barsPatternMode ?? 0;
  if (ghost) {
    const candles = ghostFeedCandleGeometry(drawing, { toX, toY });
    return boxOf(candles.flatMap((candle) => [
      {
        x: candle.x - candle.bodyWidth / 2,
        y: drawing.ghostFeedDrawWick === false
          ? ghostFeedBodyGeometry(candle).top
          : Math.min(candle.high, candle.low),
      },
      {
        x: candle.x + candle.bodyWidth / 2,
        y: drawing.ghostFeedDrawWick === false
          ? ghostFeedBodyGeometry(candle).top + ghostFeedBodyGeometry(candle).height
          : Math.max(candle.high, candle.low),
      },
    ]));
  }
  if ([1, 3, 4, 5, 6].includes(mode)) {
    const linePoints = [1, 3, 4, 5, 6].includes(mode)
      ? points.map((point) => ({
          x: point.x,
          y: barsPatternLineY(point, mode as NonNullable<Drawing["barsPatternMode"]>),
        }))
      : points;
    return boxOf(linePoints);
  }
  const width = barBodyWidth(points);
  return boxOf(barsPatternSegments(points, width, mode).flatMap(([x1, y1, x2, y2]) => [
    { x: x1, y: y1 }, { x: x2, y: y2 },
  ]));
}

export function patternTool(tool: "barsPattern" | "ghostFeed"): DrawingToolPlugin {
  return {
    tool,
    minPoints: 2,
    render(context, drawing, projector, selected) {
      renderPatternTool(tool, context, drawing, projector, selected);
    },
    hitTest(drawing, px, py, toX, toY) {
      return hitTestPatternTool(tool, drawing, px, py, toX, toY);
    },
    movePoints: defaultMovePoints,
    boundingBox(drawing, toX, toY) {
      return boundingBoxPatternTool(tool, drawing, toX, toY);
    },
  };
}
