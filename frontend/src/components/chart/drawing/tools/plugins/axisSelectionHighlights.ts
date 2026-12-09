import type { Drawing } from "@/types";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { Projector } from "../../drawingRenderer";
import { drawPriceAxisValueLabel, formatAxisTime } from "./axisLabels";

const SELECTION_AXIS_BLUE = "#2962FF";
const SELECTION_AXIS_FILL = "rgba(41, 98, 255, 0.16)";
const TIME_PILL_HEIGHT = 18;
const TIME_PILL_EDGE_GAP = 3;
const TIME_PILL_PADDING = 6;
const PRICE_BAND_WIDTH = 64;

function drawTimePill(
  g: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  proj: Projector,
): number {
  const pillW = Math.min(
    Math.max(36, Math.ceil(text.length * 7 + TIME_PILL_PADDING * 2)),
    Math.max(36, proj.width - 8),
  );
  const pillX = Math.max(4, Math.min(centerX - pillW / 2, proj.width - pillW - 4));
  const pillY = Math.max(0, proj.height - TIME_PILL_HEIGHT - TIME_PILL_EDGE_GAP);
  g.save();
  g.fillStyle = SELECTION_AXIS_BLUE;
  g.beginPath();
  g.roundRect(pillX, pillY, pillW, TIME_PILL_HEIGHT, 3);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = "500 10px monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, pillX + pillW / 2, pillY + TIME_PILL_HEIGHT / 2 + 0.5);
  g.restore();
  return pillW;
}

/**
 * Paint TradingView-style blue selection range bands and endpoint pills on the
 * time-axis strip (and right price-axis edge) for multi-point line-family tools.
 */
export function drawSelectionAxisHighlights(
  g: CanvasRenderingContext2D,
  drawing: Drawing,
  proj: Projector,
): void {
  const toolGroup = getDrawingToolManifestEntry(drawing.tool).group;
  if (
    drawing.id === "__pending" ||
    drawing.visible === false ||
    proj.paneHeight == null ||
    drawing.points.length < 2 ||
    (toolGroup !== "lines" && toolGroup !== "fibonacci")
  ) {
    return;
  }

  const timeSamples = drawing.points
    .map((pt) => ({ time: pt.time, x: proj.toX(pt.time) }))
    .filter((item): item is { time: number; x: number } => item.x !== null && Number.isFinite(item.x));

  if (timeSamples.length >= 2) {
    let minItem = timeSamples[0];
    let maxItem = timeSamples[0];
    for (const item of timeSamples) {
      if (item.x < minItem.x) minItem = item;
      if (item.x > maxItem.x) maxItem = item;
    }
    const TIME_AXIS_STRIP_HEIGHT = 28;
    const axisTop = Math.max(0, proj.height - TIME_AXIS_STRIP_HEIGHT);
    const axisHeight = proj.height - axisTop;
    if (axisHeight > 0 && maxItem.x - minItem.x > 1) {
      g.save();
      g.fillStyle = SELECTION_AXIS_FILL;
      g.fillRect(minItem.x, axisTop, maxItem.x - minItem.x, axisHeight);
      g.restore();
    }
    const zone = proj.market?.timeZone ?? "UTC";
    const lang = proj.language ?? "en";
    const minW = drawTimePill(g, formatAxisTime(minItem.time, zone, lang), minItem.x, proj);
    if (Math.abs(maxItem.x - minItem.x) >= minW + 6) {
      drawTimePill(g, formatAxisTime(maxItem.time, zone, lang), maxItem.x, proj);
    }
  }

  // Regression Trend computes levels statistically from bar closes rather than
  // raw click prices, and two-point lines draw price labels separately when enabled.
  if (drawing.tool === "regressionTrend" || drawing.showPriceLabels) return;

  const priceSamples = drawing.points
    .map((pt) => ({ price: pt.price, y: proj.toY(pt.price) }))
    .filter((item): item is { price: number; y: number } => item.y !== null && Number.isFinite(item.y));

  if (priceSamples.length >= 2) {
    let minYItem = priceSamples[0];
    let maxYItem = priceSamples[0];
    for (const item of priceSamples) {
      if (item.y < minYItem.y) minYItem = item;
      if (item.y > maxYItem.y) maxYItem = item;
    }
    const bandTop = Math.max(0, minYItem.y);
    const bandBottom = Math.min(proj.paneHeight, maxYItem.y);
    if (bandBottom - bandTop > 1) {
      g.save();
      g.fillStyle = SELECTION_AXIS_FILL;
      g.fillRect(Math.max(0, proj.width - PRICE_BAND_WIDTH), bandTop, PRICE_BAND_WIDTH, bandBottom - bandTop);
      g.restore();
    }
    drawPriceAxisValueLabel(g, minYItem.price, SELECTION_AXIS_BLUE, proj, minYItem.y);
    if (Math.abs(maxYItem.y - minYItem.y) >= 20) {
      drawPriceAxisValueLabel(g, maxYItem.price, SELECTION_AXIS_BLUE, proj, maxYItem.y);
    }
  }
}

/** Cache key for selected drawings whose points drive axis selection highlights. */
export function selectedAxisHighlightsSignature(
  drawings: readonly Drawing[],
  selectedDrawingId: string | null,
  selectedDrawingIds?: ReadonlySet<string>,
): string {
  if (!selectedDrawingId && (!selectedDrawingIds || selectedDrawingIds.size === 0)) {
    return "-";
  }
  const parts: string[] = [];
  for (const drawing of drawings) {
    if (drawing.visible === false) continue;
    const isSelected =
      selectedDrawingId === drawing.id ||
      (selectedDrawingIds?.has(drawing.id) ?? false);
    if (!isSelected) continue;
    const coords = drawing.points
      .map((point) => `${point.time}:${point.price}`)
      .join(",");
    parts.push(`${drawing.id}=${coords}`);
  }
  return parts.join("|") || "-";
}

/** Paint selection axis highlights across any visible drawing set (including delegated ones). */
export function paintSelectedAxisHighlights(
  g: CanvasRenderingContext2D,
  drawings: readonly Drawing[],
  selectedDrawingId: string | null,
  selectedDrawingIds: ReadonlySet<string> | undefined,
  proj: Projector,
): void {
  for (const drawing of drawings) {
    if (drawing.visible === false) continue;
    const isSelected =
      selectedDrawingId === drawing.id ||
      (selectedDrawingIds?.has(drawing.id) ?? false);
    if (isSelected) {
      drawSelectionAxisHighlights(g, drawing, proj);
    }
  }
}
