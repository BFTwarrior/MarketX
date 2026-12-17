import { fireEvent, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { createInitialMachine } from "./machine";
import { useCreationPointerSession, type CreationPointerSessionOptions } from "./useCreationPointerSession";

function textTool(canvas: HTMLCanvasElement): CreationPointerSessionOptions {
  return {
    canvasRef: { current: canvas },
    fromEvent: () => ({ time: 123, price: 456 }),
    getState: () => ({
      activeTool: "text",
      drawColor: "#cc5500",
      ctxReady: true,
      drawingToolPreferences: { keepDrawing: true },
    }),
    toX: value => value,
    toY: value => value,
    setActiveTool: vi.fn(),
    machineRef: { current: createInitialMachine() },
    creationSessionRef: { current: null },
    creationDragRef: { current: null },
    creationMoveCoalescerRef: { current: null },
    creationReleaseGuardRef: { current: null },
    activePointerIdRef: { current: null },
    pointerClaimedRef: { current: false },
    dragActiveRef: { current: false },
    freezeChartRef: { current: undefined },
    snapPointRef: { current: undefined },
    previousActiveToolRef: { current: "text" },
    previousCancellationKeyRef: { current: undefined },
    cancellationKeyRef: { current: undefined },
    reset: vi.fn(),
    applyCreationOutcome: vi.fn(),
    capturePointer: vi.fn(),
    releaseCapture: vi.fn(),
  };
}

test("a mounted text tool uses the latest callback without rebinding or leaking a pointer listener", () => {
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 240, 180);
  document.body.appendChild(canvas);
  const options = textTool(canvas);
  const original = vi.fn();
  const updated = vi.fn();
  const down = () => fireEvent.pointerDown(canvas, { button: 0, clientX: 20, clientY: 30, pointerId: 1 });
  const register = vi.spyOn(document, "addEventListener");
  const bindings = () => register.mock.calls.filter(([type]) => type === "pointerdown").length;
  const hook = renderHook(
    (onTextPlace) => useCreationPointerSession({ ...options, onTextPlace }),
    { initialProps: original },
  );
  try {
    const initialBindings = bindings();
    down();
    expect(original).toHaveBeenCalledTimes(1);
    hook.rerender(updated);
    down();
    expect(bindings()).toBe(initialBindings);
    expect(original).toHaveBeenCalledTimes(1);
    expect(updated).toHaveBeenCalledWith("text", expect.objectContaining({ time: 123, price: 456 }), "#cc5500");
  } finally {
    hook.unmount();
    register.mockRestore();
    down();
    canvas.remove();
  }
  expect(updated).toHaveBeenCalledTimes(1);
});
