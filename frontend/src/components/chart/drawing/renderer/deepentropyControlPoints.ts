import type { DrawingManager, SceneItem } from "lightweight-charts-drawing";
import {
  ANCHOR_HALO_ALPHA,
  ANCHOR_HALO_GAP,
  ANCHOR_HALO_WIDTH,
  ANCHOR_RADIUS,
  ANCHOR_RING_COLOR,
  anchorStrokeWidth,
  drawingHitCursor,
} from "./controlPoints";

type AnchorItem = Extract<SceneItem, { t: "anchors" }>;
type AnchorShape = Extract<SceneItem, { t: "circle" | "rect" }>;

function shape(point: AnchorItem["pts"][number], radius: number, square: boolean, corner: number): AnchorShape {
  return square
    ? { t: "rect", x: point.x - radius, y: point.y - radius, w: radius * 2, h: radius * 2, rx: corner, ry: corner }
    : { t: "circle", cx: point.x, cy: point.y, r: radius };
}

/** Keep the library's projected handles and hit tests; replace only the paint items. */
export function bindDeepentropyControlPoints(
  manager: DrawingManager,
  host: HTMLElement,
  background: () => string,
): () => void {
  const scenes = manager.scenes;
  const cursorAt = manager.cursorAt;
  let press: { pointerId: number; drawingId: string; dragging: boolean } | null = null;

  manager.scenes = (width, height) => scenes.call(manager, width, height).map((row) => ({
    ...row,
    scene: row.scene.flatMap((item): SceneItem[] => {
      if (item.t !== "anchors") return [item];
      return item.pts.flatMap((point, index): SceneItem[] => {
        const active = row.hoveredAnchor === index;
        if (active && press?.dragging) return [];
        const square = item.squares?.includes(index) ?? false;
        const strokeWidth = anchorStrokeWidth(row.selected, active && press !== null);
        const ring: AnchorShape = {
          ...shape(point, ANCHOR_RADIUS - strokeWidth / 2, square, 3),
          fill: background(),
          stroke: ANCHOR_RING_COLOR,
          strokeWidth,
        };
        if (!active) return [ring];
        return [{
          ...shape(point, ANCHOR_RADIUS + ANCHOR_HALO_GAP, square, 4.5),
          stroke: ANCHOR_RING_COLOR,
          strokeOpacity: ANCHOR_HALO_ALPHA,
          strokeWidth: ANCHOR_HALO_WIDTH,
        }, ring];
      });
    }),
  }));

  manager.cursorAt = () => {
    const original = cursorAt.call(manager);
    if (manager.tool() !== null || !manager.hoveredId() || !original) return original;
    const body = original === "move" || original === "pointer";
    return body && press?.dragging ? "grabbing" : drawingHitCursor(body);
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || manager.tool() !== null) return;
    const drawingId = manager.hoveredId();
    if (!drawingId || manager.get(drawingId)?.locked) return;
    press = { pointerId: event.pointerId, drawingId, dragging: false };
    manager.redraw();
  };
  const clearPress = () => {
    if (!press) return;
    press = null;
    manager.redraw();
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId === press?.pointerId) clearPress();
  };
  // An update from the manager means its real drag crossed the movement threshold.
  const offUpdate = manager.on("update", (drawing) => {
    if (press?.drawingId === drawing.id) press.dragging = true;
  });
  const offGesture = manager.on("gestureEnd", clearPress);
  host.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("blur", clearPress);

  return () => {
    manager.scenes = scenes;
    manager.cursorAt = cursorAt;
    offUpdate();
    offGesture();
    host.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onUp, true);
    window.removeEventListener("blur", clearPress);
  };
}
