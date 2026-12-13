import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WatchlistContextMenu } from "./WatchlistContextMenu";

vi.mock("@/hooks/useFloatingSurface", () => ({
  useFloatingSurface: () => ({
    surfaceRef: { current: null },
    layout: { x: 0, y: 0, maxWidth: 300, maxHeight: 300 },
  }),
}));

afterEach(cleanup);

it("disables unavailable alert creation and keeps removal actionable", () => {
  const onCreateAlert = vi.fn();
  const onRemove = vi.fn();
  render(
    <WatchlistContextMenu language="en" state={{ ticker: "AAA", x: 0, y: 0 }}
      onClose={() => undefined} onRemove={onRemove} onCreateAlert={onCreateAlert}
      disableAlertCreation />,
  );
  const alert = screen.getByRole("menuitem", { name: "Create Alert for AAA" });
  expect(alert).toHaveProperty("disabled", true);
  expect(alert.className).toContain("disabled:text-ink-faint");
  expect(alert.hasAttribute("title")).toBe(false);
  fireEvent.click(alert);
  fireEvent.click(screen.getByRole("menuitem", { name: "Remove from Watchlist" }));
  expect(onCreateAlert).not.toHaveBeenCalled();
  expect(onRemove).toHaveBeenCalledWith("AAA");
});

it("keeps the built-in removal action visible and disabled in Chinese", () => {
  const onRemove = vi.fn();
  render(
    <WatchlistContextMenu
      language="zh"
      state={{ ticker: "AAA", x: 0, y: 0 }}
      onClose={vi.fn()}
      onRemove={onRemove}
      onCreateAlert={vi.fn()}
      disableSymbolRemoval
    />,
  );
  const remove = screen.getByRole("menuitem", { name: "从自选表中移除" });
  expect(remove).toHaveProperty("disabled", true);
  fireEvent.click(remove);
  expect(onRemove).not.toHaveBeenCalled();
  expect(screen.getByRole("menuitem", { name: "为 AAA 创建警报" })).toHaveProperty("disabled", false);
});
