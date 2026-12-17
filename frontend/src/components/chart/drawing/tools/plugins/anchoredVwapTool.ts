import type { Drawing } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitTestProjector } from "../../hittest/HitTestEngine";
import { anchoredVwap, anchoredVwapBands } from "../../data/dataDrivenGeometry";
import { defaultMovePoints, type DrawingToolPlugin } from "../ToolRegistry";
import { drawPriceAxisValueLabel } from "./axisLabels";
import { anchors, anchorHits, bodyHits, boxOf, drawPath, mappedSeries, snapshot, type XY } from "./dataDrivenToolHelpers";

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


export { anchoredVwapTool };
