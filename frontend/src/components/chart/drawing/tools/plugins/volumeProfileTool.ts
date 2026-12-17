import type { Drawing } from "@/types";
import type { HitTestProjector } from "../../hittest/HitTestEngine";
import { calculateVolumeProfile, type VolumeProfileBin, type VolumeProfileMetadata } from "../../data/dataDrivenGeometry";
import { resolveVolumeProfileConfig, type ResolvedVolumeProfileConfig } from "../../../../../types/volumeProfile";
import { TOL, defaultMovePoints, distToSegment, type DrawingToolPlugin } from "../ToolRegistry";
import { anchors, anchorHits, boxOf, snapshot, type XY } from "./dataDrivenToolHelpers";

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
function prepareVolumeProfileProjection(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  anchored: boolean,
): {
  config: ResolvedVolumeProfileConfig;
  anchorPoints: XY[];
  result: ReturnType<typeof calculateVolumeProfile> | null;
  metadata: VolumeProfileMetadata;
  left: number;
  width: number;
  right: number;
} {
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
      config, anchorPoints, result: null,
      metadata: { ...EMPTY_VOLUME_PROFILE_METADATA, valueAreaPercent: config.volumeProfileValueAreaPercent },
      left: 0, width: 0, right: 0,
    };
  }
  const result = calculateVolumeProfile(
    data, config.volumeProfileRows, config.volumeProfileValueAreaPercent,
    { layout: config.volumeProfileRowsLayout, tickSize: d.dataSnapshot?.tickSize },
  );
  const start = toX(d.points[0].time);
  const anchoredEndTime = Math.max(d.points[0].time + 1, data[data.length - 1].time);
  const end = toX(anchored || config.volumeProfileExtendRight
    ? anchoredEndTime : (secondAnchorTime ?? d.points[0].time));
  if (start == null || end == null || !result.bins.length) {
    return {
      config, anchorPoints, result: null, metadata: result.metadata,
      left: 0, width: 0, right: 0,
    };
  }
  const rawWidth = Math.abs(end - start);
  const width = Math.max(24, rawWidth);
  const left = Math.min(start, end);
  return { config, anchorPoints, result, metadata: result.metadata, left, width, right: left + width };
}

function projectVolumeProfileRowsAndLines(
  config: ResolvedVolumeProfileConfig,
  result: ReturnType<typeof calculateVolumeProfile>,
  left: number,
  width: number,
  right: number,
  toY: HitTestProjector,
): Pick<VolumeProfileProjectedGeometry, "rows" | "lines" | "box"> {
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

  return { rows, lines, box: { left, right, width } };
}

export function projectVolumeProfileGeometry(
  d: Drawing,
  toX: HitTestProjector,
  toY: HitTestProjector,
  anchored = d.tool === "anchoredVolumeProfile",
): VolumeProfileProjectedGeometry {
  const prepared = prepareVolumeProfileProjection(d, toX, toY, anchored);
  const { config, anchorPoints, result, metadata } = prepared;
  if (!result) {
    return { rows: [], lines: [], metadata, config, anchorPoints, box: null };
  }
  const projected = projectVolumeProfileRowsAndLines(
    config, result, prepared.left, prepared.width, prepared.right, toY,
  );
  return { ...projected, metadata: result.metadata, config, anchorPoints };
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

export function profileTool(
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
