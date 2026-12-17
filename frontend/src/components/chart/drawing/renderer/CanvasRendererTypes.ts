import type { Drawing, Point } from "@/types";
import type { RefObject } from "react";
import type { Projector } from "../drawingRenderer";

export type RenderMachine = {
  state: string;
  anchors: Point[];
  drawingTool: Drawing["tool"] | null;
  dragAnchor?: number;
};

export interface RenderFrameData {
  drawings: Drawing[];
  /** Full visible drawings list (including delegated package drawings) for axis highlights. */
  axisHighlightDrawings?: Drawing[];
  drawingsHidden: boolean;
  selectedDrawingId: string | null;
  selectedDrawingIds?: Set<string>;
  drawColor: string;
  activeTool: Drawing["tool"];
  machine: RenderMachine | null;
  chartReady: boolean;
  /** Map of drawing ID to live points during drag. */
  livePoints: Map<string, Point[]> | null;
  draggingId: string | null;
  hoveredId: string | null;
  /** Hovered control point of hoveredId, or -1 when only the body is hovered. */
  hoveredAnchorIndex?: number | null;
  /** Chart background used as the TradingView anchor fill. */
  anchorBackground?: string;
  /** Pane height without the time-axis strip for pane-relative handles. */
  paneHeight?: number;
  barIntervalSeconds?: number;
  marketContext?: Projector["market"];
  /** Interface language used by canvas-drawn chrome. */
  language?: Projector["language"];
}

export interface RenderLoopDeps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  getData: () => RenderFrameData;
  onVersionChange?: (cb: () => void) => () => void;
}

export interface RenderLoop {
  markDirty: (force?: boolean, followViewport?: boolean) => void;
  renderNow: () => void;
  destroy: () => void;
}
