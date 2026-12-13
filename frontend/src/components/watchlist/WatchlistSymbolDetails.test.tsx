import { cleanup, render, screen } from "@testing-library/react";
import type { MarketQuote } from "@/types";
import { translate, type AppLanguage } from "@/i18n/localization";
import { afterEach, expect, it, vi } from "vitest";
import { WATCHLIST_COPY, WATCHLIST_DETAILS_TOGGLE_LABELS } from "./watchlistDetailsCopy";
import { WatchlistSymbolDetails } from "./WatchlistSymbolDetails";

const { useQuoteMock } = vi.hoisted(() => ({
  useQuoteMock: vi.fn(),
}));

vi.mock("@/hooks/useQuote", () => ({
  useQuote: useQuoteMock,
}));

vi.mock("@/components/watchlist/SymbolLogo", () => ({
  SymbolLogo: () => null,
}));

const ticker = "BINANCE:BTCUSDT";

function quote(overrides: Partial<MarketQuote> = {}): MarketQuote {
  return {
    symbol: ticker,
    last: 10.25,
    change: 1.25,
    changePct: 5,
    low: 9,
    high: 11,
    open: 9.5,
    prevClose: 9,
    volume: 1_500,
    bid: 10.2,
    ask: 10.3,
    timestamp: 1,
    ...overrides,
  };
}

function renderDetails(
  value: MarketQuote | undefined,
  collapsed = false,
  language: AppLanguage = "zh",
) {
  useQuoteMock.mockReturnValue(value);
  return render(
    <WatchlistSymbolDetails
      ticker={ticker}
      language={language}
      collapsed={collapsed}
      onToggleCollapsed={() => undefined}
    />,
  );
}

afterEach(() => {
  cleanup();
  useQuoteMock.mockReset();
});

it("renders the quote fields and optional market details supplied by the provider", () => {
  renderDetails(quote());

  expect(screen.getByText(translate("zh", "watchlist.details.dayRange"))).not.toBeNull();
  expect(screen.getByText(translate("zh", "watchlist.details.openPrice"))).not.toBeNull();
  expect(screen.getByText(translate("zh", "watchlist.details.prevClose"))).not.toBeNull();
  expect(screen.getByText(translate("zh", "watchlist.details.volume"))).not.toBeNull();
  expect(screen.getByText(translate("zh", "watchlist.details.bidAsk"))).not.toBeNull();
  expect(screen.getByText("1.50K")).not.toBeNull();
});

it("omits the expanded quote fields when symbol details are collapsed", () => {
  renderDetails(quote(), true);

  expect(screen.queryByText(translate("zh", "watchlist.details.dayRange"))).toBeNull();
  expect(screen.queryByText(translate("zh", "watchlist.details.openPrice"))).toBeNull();
  expect(
    screen.getByRole("button", {
      name: WATCHLIST_DETAILS_TOGGLE_LABELS.zh.expand,
    }),
  ).not.toBeNull();
});

it("shows the available 30-day turnover and leaves the unwired indicator action disabled", () => {
  renderDetails(quote({ volume30d: 30_000 }));

  expect(screen.getByText(WATCHLIST_COPY.zh.volume30dTurnover)).not.toBeNull();
  expect(screen.getByText("30.00K")).not.toBeNull();
  expect(
    screen.getByRole("button", { name: WATCHLIST_COPY.zh.indicator }),
  ).toHaveProperty("disabled", true);
});

it("omits the bid and ask row when the quote contains only one side", () => {
  renderDetails(quote({ ask: undefined }));

  expect(screen.queryByText(translate("zh", "watchlist.details.bidAsk"))).toBeNull();
});


it.each(["en", "zh", "zh-TW", "ja", "vi", "ko"] as const)(
  "localizes the details toggle labels for %s",
  (language) => {
    const labels = WATCHLIST_DETAILS_TOGGLE_LABELS[language];
    const { rerender } = renderDetails(quote(), true, language);

    expect(
      screen.getByRole("button", { name: labels.expand }).getAttribute("aria-expanded"),
    ).toBe("false");

    rerender(
      <WatchlistSymbolDetails
        ticker={ticker}
        language={language}
        collapsed={false}
        onToggleCollapsed={() => undefined}
      />,
    );

    expect(
      screen.getByRole("button", { name: labels.collapse }).getAttribute("aria-expanded"),
    ).toBe("true");
  },
);


it("updates the displayed quote when the selected symbol changes", () => {
  const secondTicker = "SECOND";
  const firstQuote = quote();
  const secondQuote = quote({ symbol: secondTicker, last: 42.75, low: undefined, high: undefined });
  useQuoteMock.mockImplementation((symbol: string) => symbol === ticker ? firstQuote : secondQuote);
  const { rerender } = render(
    <WatchlistSymbolDetails
      ticker={ticker}
      language="en"
      collapsed={false}
      onToggleCollapsed={() => undefined}
    />,
  );

  expect(screen.getByText("10.25")).not.toBeNull();
  rerender(
    <WatchlistSymbolDetails
      ticker={secondTicker}
      language="en"
      collapsed={false}
      onToggleCollapsed={() => undefined}
    />,
  );
  expect(screen.queryByText("10.25")).toBeNull();
  expect(screen.getByText("42.75")).not.toBeNull();
});
