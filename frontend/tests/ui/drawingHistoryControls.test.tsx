// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { drawingCommandManager } from "@/components/chart/drawing/history/CommandManager";
import { DrawingHistoryControls } from "@/components/toolbar/DrawingHistoryControls";

const command = {
  label: "test",
  execute: () => undefined,
  undo: () => undefined,
};

beforeEach(() => drawingCommandManager.clear());
afterEach(() => {
  cleanup();
  drawingCommandManager.clear();
});

describe("DrawingHistoryControls", () => {
  it("tracks disabled state as undo and redo history changes", () => {
    render(<DrawingHistoryControls />);
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "重做" });
    expect((undo as HTMLButtonElement).disabled).toBe(true);
    expect((redo as HTMLButtonElement).disabled).toBe(true);

    act(() => drawingCommandManager.execute(command));
    expect((undo as HTMLButtonElement).disabled).toBe(false);
    expect((redo as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(undo);
    expect((undo as HTMLButtonElement).disabled).toBe(true);
    expect((redo as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(redo);
    expect((undo as HTMLButtonElement).disabled).toBe(false);
    expect((redo as HTMLButtonElement).disabled).toBe(true);
  });
});
