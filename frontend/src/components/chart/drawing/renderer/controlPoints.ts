/** Canvas control point styling shared by circles and rounded squares. */
export const ANCHOR_RING_COLOR = "#1e53e5";
/** Handle sizes are in CSS pixels and do not affect the hit area. */
export const ANCHOR_RADIUS = 6;
export const MIDPOINT_VISUAL_RADIUS = 4;
export const MIDPOINT_LINE_GAP = 1;
export const POSITION_HANDLE_VISUAL_RADIUS = 3.5;

export function lineMidpointRadius(midpoint?: number, endpoint = ANCHOR_RADIUS): number {
  // Old drawings can store the endpoint radius for both handle types.
  const requested = midpoint != null && midpoint < endpoint ? midpoint : MIDPOINT_VISUAL_RADIUS;
  return Math.max(1, Math.min(requested, endpoint - 1));
}

/** Transient pointer feedback, separate from stored drawing styles. */
export interface ControlPointInteraction {
  drawingId: string;
  anchorIndex: number;
  phase: "hovered" | "pressed" | "dragging";
}
export const ANCHOR_HALO_ALPHA = 0.2;
export const ANCHOR_HALO_WIDTH = 3;
export const ANCHOR_HALO_GAP = 1.5;

export function anchorStrokeWidth(selected: boolean, pressed: boolean): number {
  return selected || pressed ? 2 : 1;
}

export function drawingHitCursor(isBody: boolean): "pointer" | "default" {
  return isBody ? "pointer" : "default";
}

export interface AnchorRenderState {
  /** The owner drawing is selected (ring stroke 2 instead of 1). */
  selected: boolean;
  /** Projected centre of the hovered anchor (TV 20% halo), or null. */
  hovered: { x: number; y: number } | null;
  phase?: ControlPointInteraction["phase"];
}

let anchorBackground = "#ffffff";
let anchorState: AnchorRenderState = { selected: false, hovered: null };

/** Chart background used to fill anchors (theme dependent). */
export function setAnchorBackground(background: string | undefined): void {
  anchorBackground = background || "#ffffff";
}

/** Set the interaction state for the drawing that is being painted. */
export function setAnchorRenderState(patch: Partial<AnchorRenderState>): void {
  anchorState = { ...anchorState, ...patch };
}

/** Clear the per-drawing interaction state (keeps the background). */
export function resetAnchorRenderState(): void {
  anchorState = { selected: false, hovered: null };
}

export function getAnchorRenderState(): Readonly<AnchorRenderState> {
  return anchorState;
}

function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const s = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
    const n = parseInt(s, 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  return color;
}

function anchorPath(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  square: boolean,
  corner: number,
): void {
  g.beginPath();
  if (!square) {
    g.arc(x, y, radius, 0, Math.PI * 2);
    return;
  }
  const left = x - radius;
  const top = y - radius;
  const size = radius * 2;
  g.moveTo(left + corner, top);
  g.arcTo(left + size, top, left + size, top + size, corner);
  g.arcTo(left + size, top + size, left, top + size, corner);
  g.arcTo(left, top + size, left, top, corner);
  g.arcTo(left, top, left + size, top, corner);
  g.closePath();
}

/**
 * Paint one anchor using the shared ring color rather than the drawing color.
 */
export function paintAnchor(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  square = false,
  visualRadius = ANCHOR_RADIUS,
  midpoint = false,
): void {
  const radius = Number.isFinite(visualRadius)
    ? Math.max(1, Math.min(10, visualRadius))
    : ANCHOR_RADIUS;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const { selected, hovered, phase } = anchorState;
  const isActive =
    hovered != null &&
    Math.abs(hovered.x - x) < 0.5 &&
    Math.abs(hovered.y - y) < 0.5;

  // User reference: the pointer replaces the active marker during a drag.
  // Other handles remain visible, and pressing without movement keeps the halo.
  if (isActive && phase === "dragging") return;
  // User reference: the line midpoint stays thin and has no hover halo.
  const stroke = midpoint ? 1 : anchorStrokeWidth(selected, isActive && phase === "pressed");
  if (isActive && !midpoint) paintAnchorHalo(g, x, y, square, radius);
  g.save();
  g.globalAlpha = 1;
  g.setLineDash([]);
  anchorPath(g, x, y, radius - stroke / 2, square, 3);
  g.fillStyle = anchorBackground;
  g.fill();
  g.strokeStyle = ANCHOR_RING_COLOR;
  g.lineWidth = stroke;
  g.stroke();
  g.restore();
}

/**
 * Paint only the TV hover halo around an anchor. Used by the interaction
 * overlay on top of the already-painted selected anchors.
 */
export function paintAnchorHalo(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  square = false,
  visualRadius = ANCHOR_RADIUS,
): void {
  const radius = Number.isFinite(visualRadius)
    ? Math.max(1, Math.min(10, visualRadius))
    : ANCHOR_RADIUS;
  g.save();
  g.globalAlpha = 1;
  g.setLineDash([]);
  g.strokeStyle = withAlpha(ANCHOR_RING_COLOR, ANCHOR_HALO_ALPHA);
  g.lineWidth = ANCHOR_HALO_WIDTH;
  anchorPath(g, x, y, radius + ANCHOR_HALO_GAP, square, 4.5);
  g.stroke();
  g.restore();
}

export function handle(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  _color?: string,
  visualRadius?: number,
) {
  paintAnchor(g, x, y, false, visualRadius);
}

/** TradingView-style edge / corner resize handle used by box geometries. */
export function squareHandle(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  _color?: string,
  visualRadius?: number,
) {
  paintAnchor(g, x, y, true, visualRadius);
}

