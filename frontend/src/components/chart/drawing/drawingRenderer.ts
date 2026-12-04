/**
 * DrawingRenderer — pure canvas rendering for drawing objects.
 *
 * Delegates to per-tool adapters via getAdapter(). No giant switch.
 * To add a tool, register an adapter in adapters.ts — this file never changes.
 *
 * All geometry is stored in (time, price) space; the projector converts to
 * pixels so drawings stay pinned through zoom / pan / resize / timeframe change.
 */
import type { Drawing, LineStyle } from "@/types";
import type { AppLanguage } from "../../../i18n/localization";
import { getTool } from "./tools/ToolRegistry";
import {
  resetAnchorRenderState,
  setAnchorRenderState,
  type ControlPointInteraction,
} from "./renderer/controlPoints";

// Import adapters to trigger registration.
import "./tools/adapters";

export interface DrawingMarketContext {
  symbol: string;
  candles: readonly { time: number; close: number; high: number; low: number; volume?: number }[];
  /** Resolved IANA display zone. Drawing coordinates themselves remain UTC. */
  timeZone?: string;
  tickSize?: number;
  pricePrecision?: number;
  pointValue?: number;
}

export interface Projector {
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  width: number;
  height: number;
  /**
   * Height of the pane itself (without the time-axis strip below it). TradingView
   * derives pane-relative handles from it — the vertical line's square tuner sits
   * at `pane.height() / 2` — so this must be the pane box, not the drawing canvas
   * box. Adapters fall back to `height` when it is unknown.
   */
  paneHeight?: number;
  /** Active chart bar duration supplied by the composition root. */
  barIntervalSeconds?: number;
  /** Read-only market inputs for adapters whose pixels include live metrics. */
  market?: DrawingMarketContext;
  /**
   * Locale for canvas-drawn chrome (the "+ Add text" hint on an empty drawing).
   * Adapters paint outside React, so the language travels with the projector
   * instead of being read from a hook. Omitted by tests and headless callers,
   * which keep the English default.
   */
  language?: AppLanguage;
  controlPointInteraction?: ControlPointInteraction;
  hoveredDrawingId?: string | null;
}

/** Apply lineStyle to the canvas context before stroking. */
export function applyStyle(
  g: CanvasRenderingContext2D,
  style: LineStyle | undefined,
) {
  if (style === "dashed") g.setLineDash([6, 3]);
  else if (style === "dotted") g.setLineDash([2, 3]);
  else g.setLineDash([]);
}

/** Render a single drawing. Caller sets strokeStyle/lineWidth defaults. */
export function renderDrawing(
  g: CanvasRenderingContext2D,
  d: Drawing,
  proj: Projector,
  selected: boolean,
) {
  const adapter = getTool(d.tool);
  if (!adapter) return;

  g.strokeStyle = d.color;
  g.fillStyle = d.color;
  // TradingView never thickens a selected body; selection reads from the
  // anchors alone (measured: 2.0px selected == 2.0px unselected).
  g.lineWidth = d.lineWidth || 1.5;
  applyStyle(g, d.lineStyle);

  const interaction = proj.controlPointInteraction;
  const activeAnchor = selected && interaction?.drawingId === d.id
    ? adapter.getAnchors(
        d, proj.toX, proj.toY,
        proj.paneHeight != null ? { height: proj.paneHeight } : undefined,
      ).find((anchor) => anchor.index === interaction.anchorIndex)
    : undefined;
  setAnchorRenderState({
    selected,
    hovered: activeAnchor?.x != null && activeAnchor.y != null
      ? { x: activeAnchor.x, y: activeAnchor.y }
      : null,
    phase: interaction?.phase,
  });
  try {
    adapter.render(g, d, proj, selected);
  } finally {
    resetAnchorRenderState();
  }
}
