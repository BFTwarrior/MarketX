import assert from "node:assert/strict";
import Module from "node:module";
import { test } from "node:test";
import path from "node:path";
import type { Drawing } from "../../src/types/drawing";
import type { DeepentropyDrawing } from "../../src/components/chart/drawing/deepentropyDrawingAdapter";
import type * as DeepentropyLivePreview from "../../src/components/chart/drawing/deepentropyLivePreview";
import type { DeepentropyLivePreviewEventSource } from "../../src/components/chart/drawing/deepentropyLivePreview";
import {
  clearDrawingLivePreview,
  createDrawingLivePreviewToken,
  getDrawingLivePreviewSnapshot,
  mergeDrawingLivePreviews,
  publishDrawingLivePreview,
} from "../../src/components/chart/drawing/interaction/drawingLivePreview";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;
const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );
const {
  createDeepentropyLivePreviewLifecycle,
  createDeepentropyLivePreviewSession,
  reconcileDeepentropyDrawingSync,
  subscribeDeepentropyLivePreviewEvents,
} = require(
  "../../src/components/chart/drawing/deepentropyLivePreview",
) as typeof DeepentropyLivePreview;

class FakeDeepentropyEvents implements DeepentropyLivePreviewEventSource {
  private updateListeners = new Set<(drawing: DeepentropyDrawing) => void>();
  private gestureEndListeners = new Set<() => void>();

  on(event: "update", listener: (drawing: DeepentropyDrawing) => void): () => void;
  on(event: "gestureEnd", listener: () => void): () => void;
  on(
    event: "update" | "gestureEnd",
    listener: ((drawing: DeepentropyDrawing) => void) | (() => void),
  ): () => void {
    if (event === "update") {
      const updateListener = listener as (drawing: DeepentropyDrawing) => void;
      this.updateListeners.add(updateListener);
      return () => this.updateListeners.delete(updateListener);
    }
    const gestureEndListener = listener as () => void;
    this.gestureEndListeners.add(gestureEndListener);
    return () => this.gestureEndListeners.delete(gestureEndListener);
  }

  emitUpdate(drawing: DeepentropyDrawing): void {
    for (const listener of this.updateListeners) listener(drawing);
  }

  emitGestureEnd(): void {
    for (const listener of this.gestureEndListeners) listener();
  }
}

const context = { symbol: "EURUSD", layoutId: "layout-a", chartId: "pane-left" };

function drawing(
  id: string,
  sync: NonNullable<Drawing["sync"]>,
  points: Drawing["points"],
): Drawing {
  return {
    id,
    // Line tools are canvas-owned (plan A); the package live preview is exercised
    // through a still-delegated two-point tool.
    tool: "arrow",
    color: "#2962ff",
    lineWidth: 1,
    points,
    sync,
  };
}

function packageDrawing(drawing: Drawing): DeepentropyDrawing {
  return {
    id: drawing.id,
    kind: "arrow",
    points: drawing.points.map((point) => ({ ...point })),
    style: { color: drawing.color, width: drawing.lineWidth },
  };
}

test("store reconciliation preserves active pointer geometry while applying unrelated source fields", () => {
  const baseline = drawing("moving", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 10, price: 1 },
    { time: 20, price: 2 },
  ]);
  const source = { ...baseline, color: "#ff0000" };
  const active = packageDrawing({
    ...baseline,
    points: [{ time: 11, price: 7 }, { time: 21, price: 8 }],
  });
  const pending = new Map([[baseline.id, { oldPoints: baseline.points }]]);
  let discarded: string | null = null;

  const reconciled = reconcileDeepentropyDrawingSync(
    source,
    active,
    pending,
    (id) => { discarded = id; },
  );

  assert.deepEqual(reconciled?.points, active.points);
  assert.equal(reconciled?.style.color, "#ff0000");
  assert.equal(discarded, null);
  assert.equal(pending.has(baseline.id), true);
});

test("external geometry cancels only its pending group member and removed members stay absent", () => {
  const first = drawing("first", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 10, price: 1 }, { time: 20, price: 2 },
  ]);
  const second = drawing("second", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 30, price: 3 }, { time: 40, price: 4 },
  ]);
  const sources: Drawing[] = [first, second];
  const current = new Map([
    [first.id, packageDrawing({ ...first, points: [{ time: 11, price: 7 }, { time: 21, price: 8 }] })],
    [second.id, packageDrawing({ ...second, points: [{ time: 31, price: 9 }, { time: 41, price: 10 }] })],
  ]);
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => sources.find((item) => item.id === id),
    getCurrentDrawing: (id) => current.get(id),
    pendingMoves,
    isSyncing: () => false,
  });

  try {
    session.onUpdate(current.get(first.id)!);
    session.onUpdate(current.get(second.id)!);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot()[0].drawings.map((item) => item.id).sort(),
      [first.id, second.id],
    );

    const externallyChanged = {
      ...first,
      points: [{ time: 100, price: 101 }, { time: 200, price: 202 }],
    };
    sources[0] = externallyChanged;
    const acceptedExternal = reconcileDeepentropyDrawingSync(
      externallyChanged,
      current.get(first.id),
      pendingMoves,
      session.discard,
    );
    assert.deepEqual(acceptedExternal?.points, externallyChanged.points);
    assert.equal(pendingMoves.has(first.id), false);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot()[0].drawings.map((item) => item.id),
      [second.id],
    );

    const secondWithStyleChange = { ...second, color: "#00aa00" };
    sources[1] = secondWithStyleChange;
    const preservedSecond = reconcileDeepentropyDrawingSync(
      secondWithStyleChange,
      current.get(second.id),
      pendingMoves,
      session.discard,
    );
    assert.deepEqual(preservedSecond?.points, current.get(second.id)?.points);
    assert.equal(preservedSecond?.style.color, "#00aa00");
    assert.equal(pendingMoves.has(second.id), true);

    // This is the removal branch used by syncDrawings before manager.remove.
    sources.splice(1, 1);
    session.discard(second.id);
    assert.equal(pendingMoves.has(second.id), false);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);
    assert.deepEqual(
      mergeDrawingLivePreviews([], getDrawingLivePreviewSnapshot(), {
        symbol: "EURUSD",
        layoutId: "layout-a",
      }),
      [],
    );
  } finally {
    session.clear();
  }
});

test("a rejected drawing stays out for the rest of the gesture but is editable next gesture", () => {
  const original = drawing("conflicted", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 10, price: 1 }, { time: 20, price: 2 },
  ]);
  let source = original;
  let current = packageDrawing({
    ...original,
    points: [{ time: 11, price: 7 }, { time: 21, price: 8 }],
  });
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => id === source.id ? source : undefined,
    getCurrentDrawing: (id) => id === source.id ? current : undefined,
    pendingMoves,
    isSyncing: () => false,
  });
  const flushedIds: string[][] = [];
  const flush = () => {
    flushedIds.push([...pendingMoves.keys()]);
    pendingMoves.clear();
  };

  try {
    session.onUpdate(current);
    source = {
      ...original,
      points: [{ time: 100, price: 101 }, { time: 200, price: 202 }],
    };
    reconcileDeepentropyDrawingSync(source, current, pendingMoves, session.discard);
    session.onUpdate(current);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);
    session.finish(flush);

    assert.deepEqual(flushedIds[0], []);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);

    current = packageDrawing({
      ...source,
      points: [{ time: 101, price: 102 }, { time: 201, price: 203 }],
    });
    session.onUpdate(current);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot()[0].drawings.map((item) => item.id),
      [source.id],
    );
    session.finish(flush);
    assert.deepEqual(flushedIds[1], [source.id]);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);
  } finally {
    session.clear();
  }
});

test("discard without a pending gesture does not block a restored drawing's first move", () => {
  const source = drawing("restored", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 10, price: 1 }, { time: 20, price: 2 },
  ]);
  let available = false;
  const current = packageDrawing({
    ...source,
    points: [{ time: 11, price: 7 }, { time: 21, price: 8 }],
  });
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => available && id === source.id ? source : undefined,
    getCurrentDrawing: (id) => id === source.id ? current : undefined,
    pendingMoves,
    isSyncing: () => false,
  });
  let flushedIds: string[] = [];

  try {
    session.discard(source.id);
    available = true;
    session.onUpdate(current);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot()[0]?.drawings.map((item) => item.id),
      [source.id],
    );
    session.finish(() => {
      flushedIds = [...pendingMoves.keys()];
      pendingMoves.clear();
    });
    assert.deepEqual(flushedIds, [source.id]);
  } finally {
    session.clear();
  }
});

test("manager-bound session clears every gesture and is disposed only with its subscriptions", () => {
  const source = drawing("lifecycle", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
    { time: 10, price: 1 }, { time: 20, price: 2 },
  ]);
  const sources = [source];
  let current = packageDrawing({
    ...source,
    points: [{ time: 11, price: 7 }, { time: 21, price: 8 }],
  });
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => sources.find((item) => item.id === id),
    getCurrentDrawing: (id) => id === source.id ? current : undefined,
    pendingMoves,
    isSyncing: () => false,
  });
  const flushes: string[][] = [];
  const lifecycle = createDeepentropyLivePreviewLifecycle(session, () => {
    flushes.push([...pendingMoves.keys()]);
    pendingMoves.clear();
  });
  const events = new FakeDeepentropyEvents();
  const unsubscribe = subscribeDeepentropyLivePreviewEvents(
    events,
    session,
    lifecycle.finishGesture,
  );

  try {
    events.emitUpdate(current);
    events.emitGestureEnd();
    assert.deepEqual(flushes[0], [source.id]);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);

    current = packageDrawing({
      ...source,
      points: [{ time: 12, price: 9 }, { time: 22, price: 10 }],
    });
    events.emitUpdate(current);
    events.emitGestureEnd();
    assert.deepEqual(flushes[1], [source.id]);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);

    current = packageDrawing({
      ...source,
      points: [{ time: 13, price: 11 }, { time: 23, price: 12 }],
    });
    events.emitUpdate(current);
    assert.equal(getDrawingLivePreviewSnapshot().length, 1);
    lifecycle.dispose();
    unsubscribe();
    assert.deepEqual(flushes[2], [source.id]);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);

    events.emitUpdate(current);
    events.emitGestureEnd();
    assert.equal(flushes.length, 3);
    assert.equal(getDrawingLivePreviewSnapshot().length, 0);
  } finally {
    lifecycle.dispose();
    unsubscribe();
  }
});

test("delegated update events publish current group geometry before gestureEnd", () => {
  const sources = [
    drawing("primary", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
      { time: 10, price: 1 },
      { time: 20, price: 2 },
    ]),
    drawing("secondary", { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" }, [
      { time: 30, price: 3 },
      { time: 40, price: 4 },
    ]),
    drawing("local", { mode: "chart-only", symbol: "EURUSD", layoutId: "layout-a", chartId: "pane-left" }, [
      { time: 50, price: 5 },
      { time: 60, price: 6 },
    ]),
    drawing("other-symbol", { mode: "layout-symbol", symbol: "BTCUSDT", layoutId: "layout-a" }, [
      { time: 70, price: 7 },
      { time: 80, price: 8 },
    ]),
  ];
  const current = new Map(sources.map((item) => [item.id, packageDrawing(item)]));
  current.set("primary", packageDrawing({
    ...sources[0],
    points: [{ time: 11, price: 7 }, { time: 21, price: 8 }],
  }));
  current.set("secondary", packageDrawing({
    ...sources[1],
    points: [{ time: 31, price: 9 }, { time: 41, price: 10 }],
  }));
  current.set("local", packageDrawing({
    ...sources[2],
    points: [{ time: 51, price: 11 }, { time: 61, price: 12 }],
  }));
  current.set("other-symbol", packageDrawing({
    ...sources[3],
    points: [{ time: 71, price: 13 }, { time: 81, price: 14 }],
  }));
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  let syncing = false;
  let commits = 0;
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => sources.find((item) => item.id === id),
    getCurrentDrawing: (id) => current.get(id),
    pendingMoves,
    isSyncing: () => syncing,
  });
  const events = new FakeDeepentropyEvents();
  const otherToken = createDrawingLivePreviewToken();
  const unsubscribe = subscribeDeepentropyLivePreviewEvents(
    events,
    session,
    () => session.finish(() => {
      commits += 1;
    }),
  );

  try {
    events.emitUpdate(current.get("primary")!);
    const firstUpdate = getDrawingLivePreviewSnapshot();
    assert.equal(firstUpdate.length, 1);
    assert.deepEqual(firstUpdate[0].drawings[0].points, [
      { time: 11, price: 7 },
      { time: 21, price: 8 },
    ]);

    events.emitUpdate(current.get("secondary")!);
    events.emitUpdate(current.get("local")!);
    events.emitUpdate(current.get("other-symbol")!);
    const beforeGestureEnd = getDrawingLivePreviewSnapshot();
    assert.equal(beforeGestureEnd.length, 1);
    assert.deepEqual(
      beforeGestureEnd[0].drawings.map((item) => item.id).sort(),
      ["primary", "secondary"],
    );
    assert.deepEqual(
      beforeGestureEnd[0].drawings.find((item) => item.id === "secondary")?.points,
      [{ time: 31, price: 9 }, { time: 41, price: 10 }],
    );

    syncing = true;
    current.set("primary", packageDrawing({
      ...sources[0],
      points: [{ time: 12, price: 15 }, { time: 22, price: 16 }],
    }));
    events.emitUpdate(current.get("primary")!);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot()[0].drawings.find((item) => item.id === "primary")?.points,
      [{ time: 11, price: 7 }, { time: 21, price: 8 }],
    );
    syncing = false;

    publishDrawingLivePreview(otherToken, context, [{
      ...sources[0],
      points: [{ time: 90, price: 91 }, { time: 92, price: 93 }],
    }]);
    events.emitGestureEnd();
    assert.equal(commits, 1);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot().map((item) => item.token),
      [otherToken],
    );
    unsubscribe();
    events.emitUpdate(current.get("primary")!);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot().map((item) => item.token),
      [otherToken],
    );
  } finally {
    unsubscribe();
    session.clear();
    clearDrawingLivePreview(otherToken);
  }
});

test("cancel cleanup clears only its preview and does not invoke the commit callback", () => {
  const source = drawing(
    "cancelled",
    { mode: "layout-symbol", symbol: "EURUSD", layoutId: "layout-a" },
    [{ time: 1, price: 2 }, { time: 3, price: 4 }],
  );
  const updated = packageDrawing({
    ...source,
    points: [{ time: 5, price: 6 }, { time: 7, price: 8 }],
  });
  const pendingMoves = new Map<string, { oldPoints: Drawing["points"] }>();
  const session = createDeepentropyLivePreviewSession({
    context: () => context,
    getSourceDrawing: (id) => id === source.id ? source : undefined,
    getCurrentDrawing: (id) => id === source.id ? updated : undefined,
    pendingMoves,
    isSyncing: () => false,
  });
  const otherToken = createDrawingLivePreviewToken();
  let commits = 0;

  try {
    session.onUpdate(updated);
    publishDrawingLivePreview(otherToken, context, [{
      ...source,
      points: [{ time: 11, price: 12 }, { time: 13, price: 14 }],
    }]);
    session.clear();
    assert.equal(commits, 0);
    assert.deepEqual(
      getDrawingLivePreviewSnapshot().map((item) => item.token),
      [otherToken],
    );
  } finally {
    session.clear();
    clearDrawingLivePreview(otherToken);
  }
});

