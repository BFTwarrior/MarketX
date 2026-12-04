import type { Drawing, Point } from "@/types";
import {
  fromDeepentropyDrawing,
  isDeepentropyDrawing,
  toDeepentropyDrawing,
  type DeepentropyDrawing,
} from "./deepentropyDrawingAdapter";
import {
  clearDrawingLivePreview,
  createDrawingLivePreviewToken,
  publishDrawingLivePreview,
  type DrawingLivePreviewContext,
  type DrawingLivePreviewToken,
} from "./interaction/drawingLivePreview";

export interface DeepentropyPendingMove {
  oldPoints: Point[];
}

export interface DeepentropyLivePreviewSessionOptions {
  context: () => DrawingLivePreviewContext;
  getSourceDrawing: (id: string) => Drawing | undefined;
  getCurrentDrawing: (id: string) => DeepentropyDrawing | undefined;
  pendingMoves: Map<string, DeepentropyPendingMove>;
  isSyncing: () => boolean;
}

export interface DeepentropyLivePreviewSession {
  onUpdate: (drawing: DeepentropyDrawing) => void;
  discard: (id: string) => void;
  finish: (flush: () => void) => void;
  clear: () => void;
}

export interface DeepentropyLivePreviewLifecycle {
  finishGesture: () => void;
  dispose: () => void;
}

export function createDeepentropyLivePreviewLifecycle(
  session: DeepentropyLivePreviewSession,
  flushMoves: () => void,
): DeepentropyLivePreviewLifecycle {
  let disposed = false;
  return {
    finishGesture: () => {
      if (disposed) return;
      session.finish(flushMoves);
    },
    dispose: () => {
      if (disposed) return;
      try {
        session.finish(flushMoves);
      } finally {
        session.clear();
        disposed = true;
      }
    },
  };
}

export function reconcileDeepentropyDrawingSync(
  source: Drawing,
  current: DeepentropyDrawing | undefined,
  pendingMoves: Map<string, DeepentropyPendingMove>,
  discardPending: (id: string) => void,
): DeepentropyDrawing | null {
  const next = toDeepentropyDrawing(source);
  if (!next || !current) return next;
  const pending = pendingMoves.get(source.id);
  if (!pending) return next;
  if (!sameGeometry(source.points, pending.oldPoints)) {
    discardPending(source.id);
    return next;
  }
  // Apply source style/metadata changes without replacing active pointer geometry.
  return { ...next, points: copyPoints(current.points) };
}

export interface DeepentropyLivePreviewEventSource {
  on(event: "update", listener: (drawing: DeepentropyDrawing) => void): () => void;
  on(event: "gestureEnd", listener: () => void): () => void;
}

export function subscribeDeepentropyLivePreviewEvents(
  manager: DeepentropyLivePreviewEventSource,
  session: DeepentropyLivePreviewSession,
  finishMoves: () => void,
): () => void {
  const offUpdate = manager.on("update", session.onUpdate);
  const offGestureEnd = manager.on("gestureEnd", finishMoves);
  return () => {
    offUpdate();
    offGestureEnd();
  };
}

export function createDeepentropyLivePreviewSession(
  options: DeepentropyLivePreviewSessionOptions,
): DeepentropyLivePreviewSession {
  let token: DrawingLivePreviewToken | null = null;
  const rejectedIds = new Set<string>();

  const clearToken = () => {
    clearDrawingLivePreview(token);
    token = null;
  };

  const clear = () => {
    clearToken();
    rejectedIds.clear();
  };

  const publishPending = (latest?: { id: string; drawing: DeepentropyDrawing }) => {
    const previews: Drawing[] = [];
    for (const [id, pending] of options.pendingMoves) {
      const original = options.getSourceDrawing(id);
      const packageDrawing = id === latest?.id
        ? latest.drawing
        : options.getCurrentDrawing(id);
      if (!original || !packageDrawing || !isDeepentropyDrawing(original)) continue;
      const updated = fromDeepentropyDrawing(packageDrawing, original);
      if (sameGeometry(pending.oldPoints, updated.points)) continue;
      previews.push(updated);
    }

    if (previews.length === 0) {
      clearToken();
      return;
    }

    token ??= createDrawingLivePreviewToken();
    publishDrawingLivePreview(token, options.context(), previews);
  };

  const onUpdate = (updatedPackageDrawing: DeepentropyDrawing) => {
    if (options.isSyncing() || rejectedIds.has(updatedPackageDrawing.id)) return;
    const source = options.getSourceDrawing(updatedPackageDrawing.id);
    if (!source || !isDeepentropyDrawing(source)) return;

    if (!options.pendingMoves.has(source.id)) {
      options.pendingMoves.set(source.id, {
        oldPoints: copyPoints(source.points),
      });
    }

    publishPending({ id: updatedPackageDrawing.id, drawing: updatedPackageDrawing });
  };

  return {
    onUpdate,
    discard: (id) => {
      if (!options.pendingMoves.delete(id)) return;
      rejectedIds.add(id);
      publishPending();
    },
    finish: (flush) => {
      try {
        flush();
      } finally {
        clear();
      }
    },
    clear,
  };
}

function copyPoints(points: readonly Point[]): Point[] {
  return points.map(({ time, price, pressure }) => ({
    time,
    price,
    ...(pressure === undefined ? {} : { pressure }),
  }));
}

function sameGeometry(left: readonly Point[], right: readonly Point[]): boolean {
  return left.length === right.length && left.every((point, index) =>
    point.time === right[index]?.time && point.price === right[index]?.price,
  );
}
