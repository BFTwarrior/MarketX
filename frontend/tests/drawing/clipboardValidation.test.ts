import assert from "node:assert/strict";
import { test } from "node:test";

import { ClipboardManager } from "../../src/components/chart/drawing/history/ClipboardManager";

test("clipboard paste validates payloads and strips unknown tools", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        readText: async () =>
          JSON.stringify([
            {
              id: "valid",
              tool: "trendline",
              color: "#2962ff",
              lineWidth: 1.5,
              points: [
                { time: 1, price: 1 },
                { time: 2, price: 2 },
              ],
            },
            {
              id: "unknown",
              tool: "future-tool",
              points: [{ time: 1, price: 1 }],
            },
          ]),
        writeText: async () => {},
      },
    },
  });
  try {
    const pasted = await new ClipboardManager().paste();
    assert.equal(pasted.length, 1);
    assert.equal(pasted[0].id, "valid");
    assert.equal(pasted[0].schemaVersion, 1);
    assert.equal(pasted[0].points[0].time, 61);
  } finally {
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});

function sample(id: string) {
  return {
    id, tool: "trendline" as const, color: "#2962ff", lineWidth: 1.5,
    points: [{ time: 1, price: 1 }, { time: 2, price: 2 }],
  };
}

test("a refused drawing copy wins over stale system data until a later successful write", async (t) => {
  let value = JSON.stringify([sample("old")]);
  let denied = true;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: {
      readText: async () => value,
      writeText: async (text: string) => {
        if (denied) throw Error("permission denied");
        value = text;
      },
    } },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  const manager = new ClipboardManager();
  await assert.rejects(manager.copy([sample("new")]), /permission denied/);
  const [drawing] = await manager.readOriginals();
  assert.equal(drawing.id, "new");
  assert.equal(drawing.points[0].time, 1);
  assert.equal((await manager.paste())[0].id, "new");
  denied = false;
  await manager.copy([sample("saved")]);
  assert.equal((await manager.readOriginals())[0].id, "saved");
  value = JSON.stringify([sample("external")]);
  assert.equal((await manager.readOriginals())[0].id, "external");
  denied = true;
  await assert.rejects(manager.copy([sample("fallback")]), /permission denied/);
  denied = false;
  await manager.copyText("plain text");
  assert.equal(manager.hasContent(), false);
  assert.deepEqual(await manager.readOriginals(), []);
});

test("a pending write cannot expose an old drawing or override a newer copy", async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: {
      readText: async () => JSON.stringify([sample("stale")]),
      writeText: (text: string) => text.includes("first") ? pending : Promise.reject(Error("denied")),
    } },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  const manager = new ClipboardManager();
  const first = manager.copy([sample("first")]);
  assert.equal((await manager.readOriginals())[0].id, "first");
  await assert.rejects(manager.copy([sample("last")]), /denied/);
  finish();
  await first;
  assert.equal((await manager.readOriginals())[0].id, "last");
});

test("pasted drawings have fresh IDs and follow the destination chart after reload", async () => {
  const { preparePastedDrawings } = await import("../../src/components/chart/drawing/history/ClipboardManager");
  const { drawingBelongsToSyncContext } = await import("../../src/components/chart/drawing/persistence/drawingSyncScope");
  const { decodeDrawingList, encodeDrawingList } = await import("../../src/components/chart/drawing/persistence/drawingCodec");
  const source = { chartId: "old", symbol: "TEST", layoutId: "first" };
  const dest = { chartId: "new", symbol: "TEST", layoutId: "second" };
  const drawing = { ...sample("orig"), sync: { mode: "chart-only" as const, ...source },
    group: { id: "g", name: "Group" }, serverRevision: 4 };
  const result = preparePastedDrawings([drawing, { ...drawing, id: "second" }], dest);
  const [copy, next] = decodeDrawingList(encodeDrawingList(result)).drawings;
  assert.equal(drawingBelongsToSyncContext(copy, dest), true);
  assert.equal(drawingBelongsToSyncContext(copy, source), false);
  assert.notEqual(copy.id, drawing.id);
  assert.notEqual(copy.id, next.id);
  assert.deepEqual(copy.points, drawing.points);
  assert.equal(copy.serverRevision, undefined);
  assert.notEqual(copy.group?.id, drawing.group.id);
  assert.equal(copy.group?.id, next.group?.id);
  assert.equal(drawing.sync.chartId, "old");
});
