import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TimeframeMenuGroups } from "./TimeframeMenuGroups";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function controls() {
  return {
    groups: [
      {
        label: "MINUTES",
        items: [
          { label: "1 minute", timeframe: "1m" as const },
          { label: "Unavailable", noData: true },
        ],
      },
    ],
    timeframe: "5m" as const,
    language: "en" as const,
    favorites: [],
    collapsedGroups: new Set<string>(),
    toggleGroup: vi.fn(),
    onToggleFavorite: vi.fn(),
    onChange: vi.fn(),
    onAddCustom: vi.fn(),
  };
}

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Select interval" }));
}

test("an interval choice closes the menu, while favoriting leaves the choice unchanged", () => {
  const props = controls();
  render(<TimeframeMenuGroups {...props} />);
  openMenu();
  const unavailable = screen.getByRole("button", { name: /Unavailable/ });
  expect((unavailable as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(unavailable);
  const favorite = screen.getByRole("button", { name: "Add to favorite intervals" });
  fireEvent.keyDown(favorite, { key: "Enter" });
  expect(props.onToggleFavorite).toHaveBeenCalledExactlyOnceWith("1m");
  expect(props.onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "1 minute" }));
  expect(props.onChange).toHaveBeenCalledExactlyOnceWith("1m");
  expect(screen.queryByText("1 minute")).toBeNull();
});

test("the group toggle and custom interval actions reach their distinct callbacks", () => {
  const props = controls();
  const view = render(<TimeframeMenuGroups {...props} />);
  openMenu();
  fireEvent.click(screen.getByRole("button", { name: "MINUTES" }));
  expect(props.toggleGroup).toHaveBeenCalledExactlyOnceWith("MINUTES");
  view.rerender(<TimeframeMenuGroups {...props} collapsedGroups={new Set(["MINUTES"])} />);
  expect(screen.queryByText("1 minute")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Add custom interval/ }));
  expect(props.onAddCustom).toHaveBeenCalledOnce();
  expect(props.onChange).not.toHaveBeenCalled();
  expect(screen.queryByText("MINUTES")).toBeNull();
});
