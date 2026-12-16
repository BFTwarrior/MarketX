import { expect, it, vi } from "vitest";
import type { IChartApi, IPanePrimitive } from "lightweight-charts";
import type { Drawing } from "@/types";
import { createPriceUnderlay } from "./priceUnderlay";
import { paintDrawingRange } from "./staticSceneCache";

vi.mock("./staticSceneCache", () => ({ paintDrawingRange: vi.fn() }));

it("composites price layers once, retaining selection, live edits, hide and cleanup", () => {
  let plugin!: IPanePrimitive;
  const requestUpdate = vi.fn();
  const pane = {
    attachPrimitive(value: IPanePrimitive) {
      plugin = value;
      plugin.attached!({ chart, requestUpdate } as Parameters<NonNullable<IPanePrimitive["attached"]>>[0]);
    },
    detachPrimitive: vi.fn(),
  };
  const chart = { panes: () => [pane] } as unknown as IChartApi;
  const underlay = createPriceUnderlay(chart, Number, Number);
  const drawings = [
    { id: "high", zIndex: 3, aboveSeries: true },
    { id: "middle", zIndex: 2 },
    { id: "low", zIndex: 1 },
    { id: "hidden", visible: false },
  ] as Drawing[];
  const scene = {
    drawings, selectedDrawingId: "middle", hoveredId: null, draggingId: null,
    drawingsHidden: false, livePoints: new Map(),
  };
  const first = underlay.update(scene);
  expect(first.drawings).toEqual([drawings[0]]);
  expect(underlay.update({ ...scene }).drawings).toBe(first.drawings);
  expect(requestUpdate).toHaveBeenCalledTimes(1);
  const view = plugin.paneViews!()[0];
  expect(view.zOrder?.()).toBe("bottom");
  const context = { save: vi.fn(), restore: vi.fn() };
  const target = {
    useMediaCoordinateSpace: (draw: (arg: unknown) => void) => draw({ context, mediaSize: { width: 400, height: 300 } }),
  };
  view.renderer()!.draw(target as never, {} as never);
  expect(paintDrawingRange).toHaveBeenCalledWith(
    context, [drawings[2], drawings[1]], 0, 2, expect.objectContaining({ width: 400 }), "middle", undefined,
  );
  scene.livePoints.set("low", []);
  expect(underlay.update(scene).drawings).toEqual([drawings[0], drawings[2]]);
  scene.livePoints.clear();
  expect(underlay.update(scene).drawings).toEqual([drawings[0]]);
  expect(underlay.update({ ...scene, drawingsHidden: true }).drawings).toEqual([]);
  expect(view.renderer()).toBeNull();
  underlay.destroy();
  expect(pane.detachPrimitive).toHaveBeenCalledWith(plugin);
});
