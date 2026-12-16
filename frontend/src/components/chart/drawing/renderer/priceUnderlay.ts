import type { IChartApi, IPanePrimitive, IPanePrimitivePaneView } from "lightweight-charts";
import type { Drawing } from "@/types";
import type { Projector } from "../drawingRenderer";
import type { RenderLoopDeps } from "./CanvasRenderer";
import { paintDrawingRange } from "./staticSceneCache";

type Scene = Pick<ReturnType<RenderLoopDeps["getData"]>,
  "drawings" | "drawingsHidden" | "selectedDrawingId" | "selectedDrawingIds" |
  "livePoints" | "draggingId" | "hoveredId" | "marketContext" | "language" | "barIntervalSeconds">;

function sameItems(a: Drawing[], b: Drawing[]) {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

// Use the pane's own scale and paint cycle, so hiding the price series never
// hides its drawings. Only in-flight edits and hover handles need the overlay.
export function createPriceUnderlay(chart: IChartApi, toX: Projector["toX"], toY: Projector["toY"]) {
  const pane = chart.panes()[0];
  let requestPaint: (() => void) | undefined;
  let previous: Scene | undefined;
  let back: Drawing[] = [];
  let front: Drawing[] = [];
  let lastLive = false;
  const views: IPanePrimitivePaneView[] = [{
    zOrder: () => "bottom",
    renderer: () => back.length ? {
      draw(target) {
        const scene = previous;
        if (!scene) return;
        target.useMediaCoordinateSpace(({ context, mediaSize: { width, height } }) => {
          const projector: Projector = {
            toX, toY, width, height, paneHeight: height, barIntervalSeconds: scene.barIntervalSeconds,
            market: scene.marketContext, language: scene.language,
          };
          context.save();
          try {
            paintDrawingRange(context, back, 0, back.length, projector, scene.selectedDrawingId, scene.selectedDrawingIds);
          } finally {
            context.restore();
          }
        });
      },
    } : null,
  }];
  const primitive: IPanePrimitive = {
    attached({ requestUpdate }) { requestPaint = requestUpdate; },
    detached() { requestPaint = undefined; },
    paneViews: () => views,
  };
  pane?.attachPrimitive?.(primitive);

  function update<T extends Scene>(scene: T): T {
    if (!requestPaint) return scene;
    let changed = false;
    const live = !!scene.livePoints?.size;
    if (lastLive || live || !previous || previous.drawings !== scene.drawings ||
        previous.drawingsHidden !== scene.drawingsHidden || previous.draggingId !== scene.draggingId ||
        previous.hoveredId !== scene.hoveredId) {
      lastLive = live;
      changed = partition(scene);
    }
    const repaint = changed || (back.length > 0 && (
      !previous || previous.selectedDrawingId !== scene.selectedDrawingId || previous.selectedDrawingIds !== scene.selectedDrawingIds
      || previous.language !== scene.language || previous.barIntervalSeconds !== scene.barIntervalSeconds
      || previous.marketContext !== scene.marketContext
    ));
    previous = scene;
    if (repaint) requestPaint();
    return { ...scene, drawings: front };
  }

  function partition(scene: Scene) {
    const nextBack: Drawing[] = [];
    const nextFront: Drawing[] = [];
    if (!scene.drawingsHidden) {
      for (const item of scene.drawings) {
        if (item.visible === false) continue;
        const active = item._textEditing || scene.livePoints?.has(item.id)
          || scene.draggingId === item.id || scene.hoveredId === item.id;
        (item.aboveSeries || active ? nextFront : nextBack).push(item);
      }
    }
    nextBack.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    const changed = !sameItems(back, nextBack);
    if (changed) back = nextBack;
    if (!sameItems(front, nextFront)) front = nextFront;
    return changed;
  }

  return {
    update,
    destroy() {
      if (requestPaint) pane.detachPrimitive(primitive);
      requestPaint = undefined;
    },
  };
}
