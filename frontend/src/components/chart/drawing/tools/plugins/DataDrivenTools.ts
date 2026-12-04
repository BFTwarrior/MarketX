/** Phase 8 Wave D candle-snapshot-backed tools. */
import type { Drawing, DrawingDataSample } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import {
  anchoredVwap,
  anchoredVwapBands,
  calculateVolumeProfile,
  regressionChannel,
  type VolumeProfileBin,
  type VolumeProfileMetadata,
} from "../../data/dataDrivenGeometry";
import {
  resolveVolumeProfileConfig,
  type ResolvedVolumeProfileConfig,
} from "../../../../../types/volumeProfile";
import { TOL, defaultGetAnchors, defaultMovePoints, distToRect, distToSegment, registerTool, type DrawingToolPlugin } from "../ToolRegistry";
import { canvasFont, handle } from "./shared";
import { drawPriceAxisValueLabel } from "./axisLabels";
import {
  projectTwoPoints,
  raySegment,
  type Segment,
} from "./lineGeometry";

export type XY = { x: number; y: number };
const snapshot = (d: Drawing) => d.dataSnapshot?.samples ?? [];
const boxOf = (points: readonly XY[]) => points.length ? { x: Math.min(...points.map(p=>p.x))-TOL, y: Math.min(...points.map(p=>p.y))-TOL, w: Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x))+TOL*2, h: Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))+TOL*2 } : null;
const bodyHits = (d:Drawing, points:readonly XY[], px:number, py:number):HitResult[] => {
  let distance=Infinity; for(let i=1;i<points.length;i++) distance=Math.min(distance,distToSegment(px,py,points[i-1].x,points[i-1].y,points[i].x,points[i].y));
  return distance<=TOL?[{drawing:d,target:"body",distance}]:[];
};
const anchorHits=(d:Drawing,px:number,py:number,toX:HitTestProjector,toY:HitTestProjector):HitResult[]=>d.points.flatMap((point,index)=>{const x=toX(point.time),y=toY(point.price);if(x==null||y==null)return[];const distance=Math.hypot(px-x,py-y);return distance<=24?[{drawing:d,target:index===0?"p1":index===1?"p2":"body",anchorIndex:index,distance} as HitResult]:[];});
function mappedSeries(
  d: Drawing,
  values: readonly number[],
  toX: HitTestProjector,
  toY: HitTestProjector,
  onePoint = false,
  timeDomain: "snapshot" | "current-anchor-range" = "snapshot",
): XY[] {
  const data = snapshot(d);
  if (!data.length || !d.points[0]) return [];
  const start = d.points[0].time;
  const end = onePoint
    ? start + Math.max(1, data[data.length - 1].time - data[0].time)
    : (d.points[1]?.time ?? start);
  return values.flatMap((value, index) => {
    const ratio = values.length === 1 ? 0 : index / (values.length - 1);
    const time = timeDomain === "current-anchor-range" && d.points[1]
      // Regression values are ordered chronologically, while anchors retain
      // creation order. Project the values over the *current* chronological
      // anchor range so coordinate edits and handle drags move/resize the
      // rendered channel without reversing its source-series slope when the
      // drawing was created right-to-left.
      ? Math.min(start, end) + Math.abs(end - start) * ratio
      // Anchored data tools keep their sample epochs (with interpolation only
      // as a compatibility fallback for historical mismatched payloads).
      : (data[index]?.time ?? start + (end - start) * ratio);
    const x = toX(time);
    const y = toY(value);
    return x == null || y == null ? [] : [{ x, y }];
  });
}

function drawPath(g: CanvasRenderingContext2D, points: readonly XY[]) {
  if (!points.length) return;
  g.beginPath();
  g.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) g.lineTo(point.x, point.y);
  g.stroke();
}

function anchors(
  g: CanvasRenderingContext2D,
  d: Drawing,
  proj: Projector,
  selected: boolean,
) {
  if (!selected) return;
  for (const point of d.points) {
    const x = proj.toX(point.time);
    const y = proj.toY(point.price);
    if (x != null && y != null) handle(g, x, y, d.color);
  }
}

function segmentFrom(points: readonly XY[]): Segment | null {
  if (points.length < 2) return null;
  return { a: points[0], b: points[points.length - 1] };
}

function projectedAnchoredVwapGeometry(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
): { line: XY[]; upper: XY[]; lower: XY[] } {
  const data = snapshot(d);
  const source = d.anchoredVwapSource ?? "hlc3";
  const line = mappedSeries(d, anchoredVwap(data, source).map((point) => point.value), toX, toY, true);
  if (d.anchoredVwapCalculateBands === false) return { line, upper: [], lower: [] };
  const bands = anchoredVwapBands(data, d.anchoredVwapBandMultiplier ?? 1, source);
  return {
    line,
    upper: mappedSeries(d, bands.map((point) => point.upper), toX, toY, true),
    lower: mappedSeries(d, bands.map((point) => point.lower), toX, toY, true),
  };
}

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

const anchoredVwapTool: DrawingToolPlugin = {
  tool: "anchoredVWAP",
  minPoints: 1,
  render(g, d, proj, selected) {
    const geometry = projectedAnchoredVwapGeometry(d, proj.toX, proj.toY);
    if (!geometry.line.length) return;
    g.save();
    g.strokeStyle = d.color;
    g.lineWidth = d.lineWidth;
    if (geometry.upper.length && geometry.lower.length) {
      g.globalAlpha = 0.55;
      drawPath(g, geometry.upper);
      drawPath(g, geometry.lower);
      g.globalAlpha = 1;
    }
    drawPath(g, geometry.line);
    if (d.showPriceLabels) {
      const current = anchoredVwap(
        snapshot(d),
        d.anchoredVwapSource ?? "hlc3",
      ).at(-1);
      const y = current ? proj.toY(current.value) : null;
      if (current && y != null) drawPriceAxisValueLabel(g, current.value, d.color, proj, y);
    }
    anchors(g, d, proj, selected);
    g.restore();
  },
  hitTest(d, px, py, toX, toY) {
    const geometry = projectedAnchoredVwapGeometry(d, toX, toY);
    return [
      ...anchorHits(d, px, py, toX, toY),
      ...bodyHits(d, geometry.line, px, py),
      ...bodyHits(d, geometry.upper, px, py),
      ...bodyHits(d, geometry.lower, px, py),
    ];
  },
  movePoints: defaultMovePoints,
  boundingBox(d, toX, toY) {
    const geometry = projectedAnchoredVwapGeometry(d, toX, toY);
    return boxOf([...geometry.line, ...geometry.upper, ...geometry.lower]);
  },
};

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

export interface VolumeProfileProjectedRow {
  x: number;
  y: number;
  w: number;
  h: number;
  displayVolume: number;
  bin: VolumeProfileBin;
}

export interface VolumeProfileProjectedLine {
  kind: "poc" | "vah" | "val";
  x1: number;
  x2: number;
  y: number;
}

export interface VolumeProfileProjectedGeometry {
  rows: VolumeProfileProjectedRow[];
  lines: VolumeProfileProjectedLine[];
  metadata: VolumeProfileMetadata;
  config: ResolvedVolumeProfileConfig;
  anchorPoints: XY[];
  box: { left: number; right: number; width: number } | null;
}

const EMPTY_VOLUME_PROFILE_METADATA: VolumeProfileMetadata = {
  source: null,
  observationCount: 0,
  profileLow: null,
  profileHigh: null,
  totalVolume: 0,
  valueAreaPercent: 70,
  targetValueAreaVolume: 0,
  valueAreaVolume: 0,
  pointOfControlIndex: null,
  pointOfControlPrice: null,
  valueAreaLowIndex: null,
  valueAreaHighIndex: null,
  valueAreaLow: null,
  valueAreaHigh: null,
};

function projectedProfileLine(
  kind: VolumeProfileProjectedLine["kind"],
  price: number | null,
  left: number,
  right: number,
  toY: HitTestProjector,
): VolumeProfileProjectedLine | null {
  if (price == null) return null;
  const y = toY(price);
  return y == null ? null : { kind, x1: left, x2: right, y };
}

/** Shared volume-profile projection used by render, hit-test, and bounds. */
export function projectVolumeProfileGeometry(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  anchored = d.tool === "anchoredVolumeProfile",
): VolumeProfileProjectedGeometry {
  const config = resolveVolumeProfileConfig(d);
  const sourceData = snapshot(d);
  const secondAnchorTime = d.points[1]?.time;
  const data = !anchored && !config.volumeProfileExtendRight && secondAnchorTime !== undefined
    ? sourceData.filter((sample) => sample.time <= secondAnchorTime)
    : sourceData;
  const anchorPoints = d.points.flatMap((point) => {
    const x = toX(point.time), y = toY(point.price);
    return x == null || y == null ? [] : [{ x, y }];
  });
  if (!data.length || !d.points[0]) {
    return {
      rows: [],
      lines: [],
      metadata: {
        ...EMPTY_VOLUME_PROFILE_METADATA,
        valueAreaPercent: config.volumeProfileValueAreaPercent,
      },
      config,
      anchorPoints,
      box: null,
    };
  }

  const result = calculateVolumeProfile(
    data,
    config.volumeProfileRows,
    config.volumeProfileValueAreaPercent,
    {
      layout: config.volumeProfileRowsLayout,
      tickSize: d.dataSnapshot?.tickSize,
    },
  );
  const start = toX(d.points[0].time);
  const anchoredEndTime = Math.max(
    d.points[0].time + 1,
    data[data.length - 1].time,
  );
  const end = toX(
    anchored || config.volumeProfileExtendRight
      ? anchoredEndTime
      : (secondAnchorTime ?? d.points[0].time),
  );
  if (start == null || end == null || !result.bins.length) {
    return {
      rows: [],
      lines: [],
      metadata: result.metadata,
      config,
      anchorPoints,
      box: null,
    };
  }

  const rawWidth = Math.abs(end - start);
  const width = Math.max(24, rawWidth);
  const left = Math.min(start, end);
  const right = left + width;
  const histogramWidth = width * config.volumeProfileWidthPercent / 100;
  const displayedVolume = (bin: VolumeProfileBin) => {
    if (config.volumeProfileVolumeMode === "delta") {
      return Math.abs(bin.upVolume - bin.downVolume);
    }
    return bin.volume;
  };
  const max = Math.max(...result.bins.map(displayedVolume), 1);
  const rows = config.volumeProfileShowHistogram
    ? result.bins.flatMap((bin) => {
        const y1 = toY(bin.low), y2 = toY(bin.high);
        if (y1 == null || y2 == null) return [];
        const displayVolume = displayedVolume(bin);
        const rowWidth = histogramWidth * displayVolume / max;
        return [{
          x: config.volumeProfilePlacement === "right"
            ? right - rowWidth
            : left,
          y: Math.min(y1, y2),
          w: rowWidth,
          h: Math.max(1, Math.abs(y2 - y1)),
          displayVolume,
          bin,
        }];
      })
    : [];

  const lines = [
    config.volumeProfileShowPointOfControl
      ? projectedProfileLine(
          "poc",
          result.metadata.pointOfControlPrice,
          left,
          right,
          toY,
        )
      : null,
    config.volumeProfileShowValueAreaHigh
      ? projectedProfileLine(
          "vah",
          result.metadata.valueAreaHigh,
          left,
          right,
          toY,
        )
      : null,
    config.volumeProfileShowValueAreaLow
      ? projectedProfileLine(
          "val",
          result.metadata.valueAreaLow,
          left,
          right,
          toY,
        )
      : null,
  ].flatMap((line) => line ? [line] : []);

  return {
    rows,
    lines,
    metadata: result.metadata,
    config,
    anchorPoints,
    box: { left, right, width },
  };
}

function renderVolumeProfileRows(
  g: CanvasRenderingContext2D,
  d: Drawing,
  geometry: VolumeProfileProjectedGeometry,
) {
  const opacity = d.opacity ?? 0.6;
  for (const row of geometry.rows) {
    if (row.w <= 0) continue;
    const valueAreaAlpha = row.bin.isValueArea ? 1 : 0.35;
    const color = row.bin.isPointOfControl
      ? d.color
      : (d.fillColor || d.color);
    g.fillStyle = color;
    if (geometry.config.volumeProfileVolumeMode === "up-down") {
      const upRatio = row.bin.volume
        ? row.bin.upVolume / row.bin.volume
        : 0;
      g.globalAlpha = opacity * valueAreaAlpha;
      g.fillRect(row.x, row.y, row.w * upRatio, row.h);
      g.globalAlpha = opacity * valueAreaAlpha * 0.55;
      g.fillRect(
        row.x + row.w * upRatio,
        row.y,
        row.w * (1 - upRatio),
        row.h,
      );
    } else {
      if (
        geometry.config.volumeProfileVolumeMode === "delta" &&
        row.bin.downVolume > row.bin.upVolume
      ) {
        g.fillStyle = "#f23645";
      }
      g.globalAlpha = opacity * valueAreaAlpha;
      g.fillRect(row.x, row.y, row.w, row.h);
    }
  }
}

function renderVolumeProfileLines(
  g: CanvasRenderingContext2D,
  d: Drawing,
  lines: readonly VolumeProfileProjectedLine[],
) {
  g.globalAlpha = 1;
  g.strokeStyle = d.color;
  g.lineWidth = Math.max(1, Math.min(2, d.lineWidth));
  for (const line of lines) {
    g.setLineDash(line.kind === "poc" ? [] : [4, 3]);
    g.beginPath();
    g.moveTo(line.x1, line.y);
    g.lineTo(line.x2, line.y);
    g.stroke();
  }
  g.setLineDash([]);
}

function profileTool(
  tool: "fixedVolumeProfile" | "anchoredVolumeProfile",
): DrawingToolPlugin {
  const anchored = tool === "anchoredVolumeProfile";
  return {
    tool,
    minPoints: anchored ? 1 : 2,
    render(g, d, proj, selected) {
      const geometry = projectVolumeProfileGeometry(
        d,
        proj.toX,
        proj.toY,
        anchored,
      );
      if (!geometry.rows.length && !geometry.lines.length && !selected) return;
      g.save();
      renderVolumeProfileRows(g, d, geometry);
      renderVolumeProfileLines(g, d, geometry.lines);
      anchors(g, d, proj, selected);
      g.restore();
    },
    hitTest(d, px, py, toX, toY) {
      const geometry = projectVolumeProfileGeometry(d, toX, toY, anchored);
      const rowHit = geometry.rows.some((row) =>
        row.w > 0 &&
        px >= row.x - TOL && px <= row.x + row.w + TOL &&
        py >= row.y - TOL && py <= row.y + row.h + TOL,
      );
      const lineDistance = geometry.lines.reduce(
        (distance, line) => Math.min(
          distance,
          distToSegment(px, py, line.x1, line.y, line.x2, line.y),
        ),
        Infinity,
      );
      return [
        ...anchorHits(d, px, py, toX, toY),
        ...(rowHit || lineDistance <= TOL
          ? [{ drawing: d, target: "body" as const, distance: rowHit ? 1 : lineDistance }]
          : []),
      ];
    },
    movePoints: defaultMovePoints,
    boundingBox(d, toX, toY) {
      const geometry = projectVolumeProfileGeometry(d, toX, toY, anchored);
      const rowPoints = geometry.rows.flatMap((row) => [
        { x: row.x, y: row.y },
        { x: row.x + row.w, y: row.y + row.h },
      ]);
      const linePoints = geometry.lines.flatMap((line) => [
        { x: line.x1, y: line.y },
        { x: line.x2, y: line.y },
      ]);
      return boxOf([...rowPoints, ...linePoints, ...geometry.anchorPoints]);
    },
  };
}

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

function patternTool(tool: "barsPattern" | "ghostFeed"): DrawingToolPlugin {
  const ghost = tool === "ghostFeed";
  return {
    tool,
    minPoints: 2,
    render(context, drawing, projector, selected) {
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
    },
    hitTest(drawing, px, py, toX, toY) {
      const points = normalizedPattern(drawing, toX, toY);
      const mode = drawing.barsPatternMode ?? 0;
      const bodyHitsResult = ghost
        ? ghostFeedCandleGeometry(drawing, { toX, toY }).flatMap((candle) => {
            const { top: bodyTop, height: bodyHeight } = ghostFeedBodyGeometry(candle);
            const bodyDistance = distToRect(
              px, py,
              candle.x - candle.bodyWidth / 2,
              bodyTop,
              candle.x + candle.bodyWidth / 2,
              bodyTop + bodyHeight,
            );
            const wickDistance = drawing.ghostFeedDrawWick === false
              ? Infinity
              : distToSegment(px, py, candle.x, Math.min(candle.high, candle.low), candle.x, Math.max(candle.high, candle.low));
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
    },
    movePoints: defaultMovePoints,
    boundingBox(drawing, toX, toY) {
      const points = normalizedPattern(drawing, toX, toY);
      const mode = drawing.barsPatternMode ?? 0;
      if (ghost) {
        const candles = ghostFeedCandleGeometry(drawing, { toX, toY });
        return boxOf(candles.flatMap((candle) => [
          { x: candle.x - candle.bodyWidth / 2, y: drawing.ghostFeedDrawWick === false
            ? ghostFeedBodyGeometry(candle).top
            : Math.min(candle.high, candle.low) },
          { x: candle.x + candle.bodyWidth / 2, y: drawing.ghostFeedDrawWick === false
            ? ghostFeedBodyGeometry(candle).top + ghostFeedBodyGeometry(candle).height
            : Math.max(candle.high, candle.low) },
        ]));
      }
      if ([1, 3, 4, 5, 6].includes(mode)) {
        const linePoints = !ghost && [1, 3, 4, 5, 6].includes(mode)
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
    },
  };
}

registerTool(anchoredVwapTool);registerTool(regressionTrendTool);
registerTool(profileTool("fixedVolumeProfile"));registerTool(profileTool("anchoredVolumeProfile"));
registerTool(patternTool("barsPattern"));registerTool(patternTool("ghostFeed"));
