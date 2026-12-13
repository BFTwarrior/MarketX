import { renderHook, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SortKey } from "@/store/watchlistStore";
import { useWatchlistQuoteSubscriptions } from "./useWatchlistQuoteSubscriptions";

const { subscribe, unsubscribe } = vi.hoisted(() => ({
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));
vi.mock("@/store/marketDataStore", () => ({
  getMarketDataState: () => ({ subscribe, unsubscribe }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("subscribes all listed symbols for numeric sorting and releases them on list change or unmount", () => {
  const { rerender, unmount } = renderHook(
    ({ symbols, visible, sort }: { symbols: string[]; visible: string[]; sort: SortKey }) =>
      useWatchlistQuoteSubscriptions(symbols, visible, sort),
    { initialProps: { symbols: ["AAA", "BBB"], visible: ["AAA"], sort: "manual" as SortKey } },
  );
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(subscribe).toHaveBeenCalledWith({ symbol: "AAA", channels: ["ticker"] });

  rerender({ symbols: ["AAA", "BBB"], visible: ["AAA"], sort: "price" });
  expect(subscribe).toHaveBeenCalledWith({ symbol: "BBB", channels: ["ticker"] });
  expect(subscribe).toHaveBeenCalledTimes(2);

  rerender({ symbols: ["CCC"], visible: ["CCC"], sort: "volume" });
  expect(unsubscribe).toHaveBeenCalledWith("AAA");
  expect(unsubscribe).toHaveBeenCalledWith("BBB");
  expect(subscribe).toHaveBeenCalledWith({ symbol: "CCC", channels: ["ticker"] });
  unmount();
  expect(unsubscribe).toHaveBeenCalledWith("CCC");
  expect(unsubscribe).toHaveBeenCalledTimes(3);
});

it("releases nonvisible symbols when numeric sorting is cleared", () => {
  const { rerender, unmount } = renderHook(
    ({ sort }: { sort: SortKey }) =>
      useWatchlistQuoteSubscriptions(["AAA", "BBB"], ["AAA"], sort),
    { initialProps: { sort: "change" as SortKey } },
  );
  expect(subscribe).toHaveBeenCalledTimes(2);
  rerender({ sort: "manual" });
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalledWith("BBB");
  unmount();
  expect(unsubscribe).toHaveBeenCalledWith("AAA");
});
