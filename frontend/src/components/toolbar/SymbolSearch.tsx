"use client";

import { useMemo, useState } from "react";
import { Dropdown } from "@/components/ui/Dropdown";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import {
  getMarketSymbol,
  isPublicSpotProvider,
  registerPublicSpotSymbol,
} from "@/services/market-data/symbols";
import { formatWatchlistTicker } from "@/components/watchlist/watchlistModel";
import { publicSpotFromQuery } from "./publicSpotQuery";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { useAtomValue, useSetAtom } from "jotai";
import { symbolAtom, setSymbolAtom } from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { chartSettingsActiveTabAtom, chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { SymbolSearchPanel } from "./SymbolSearchPanel";
import { SymbolSettingsButton } from "./SymbolSettingsButton";
import { cleanExchangeName, formatCleanSymbol } from "@/components/chart/exchangeDisplay";

function useSymbolSearchResults(q: string) {
  const marketSymbols = useMarketSymbols();
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return marketSymbols;
    const compact = t.replace(/[^a-z0-9]/g, "");
    return marketSymbols.filter((s) =>
      s.id.toLowerCase().includes(t) ||
      s.name.toLowerCase().includes(t) ||
      `${s.base ?? ""}${s.quote ?? ""}`.toLowerCase().includes(compact),
    );
  }, [marketSymbols, q]);

  const typedSpot = publicSpotFromQuery(q);
  const canUseTyped = Boolean(typedSpot) &&
    !results.some((entry) => entry.id.toUpperCase() === typedSpot?.id);
  const resultGroups = useMemo(() => {
    const groups = new Map<string, typeof results>();
    for (const item of results) {
      const exchange = cleanExchangeName(item.exchange, item.provider);
      const group = groups.get(exchange) ?? [];
      group.push(item);
      groups.set(exchange, group);
    }
    const order = ["Binance", "Bybit", "OKX", "Bitget", "Gate", "MT5", "OANDA", "TwelveData"];
    return [...groups.entries()]
      .sort(([left], [right]) => {
        const leftIndex = order.indexOf(left);
        const rightIndex = order.indexOf(right);
        return (leftIndex < 0 ? order.length : leftIndex) - (rightIndex < 0 ? order.length : rightIndex) || left.localeCompare(right);
      })
      .map(([exchange, items]) => ({ exchange, symbols: items.slice(0, 35) }));
  }, [results]);

  return { resultGroups, canUseTyped, typedSpot };
}

/**
 * Symbol capsule in the top toolbar.
 *
 * Geometry is content-driven, measured from TradingView (evidence/
 * b2-tv-capsule-chain.json): `12px + label + 34px` produced the observed
 * 128×28 box for BTCUSDT/14px-600. The trailing 34px is reserved by the
 * absolutely-positioned 32×28 "open symbol settings" control, so a short ticker
 * and a long one both keep the same left label inset instead of a hardcoded
 * width that would clip one of them.
 */
export function SymbolSearch() {
  const symbol = useAtomValue(symbolAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const language = useAtomValue(appLanguageAtom);
  const setSettingsOpen = useSetAtom(chartSettingsDialogOpenAtom);
  const setSettingsTab = useSetAtom(chartSettingsActiveTabAtom);
  const [q, setQ] = useState("");

  const { resultGroups, canUseTyped, typedSpot } = useSymbolSearchResults(q);
  const meta = getMarketSymbol(symbol);
  // TradingView writes a public spot pair as one token: no exchange prefix and
  // no dash/underscore separator ("BTCUSDT", not "OKX:BTC-USDT").
  const label = isPublicSpotProvider(meta?.provider)
    ? formatWatchlistTicker(symbol)
    : formatCleanSymbol(symbol, meta?.providerSymbol) || "Symbol";
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: translate(language, "symbolSearch.placeholder"),
    placement: "bottom",
  });
  const settingsTitle = translate(language, "toolbar.symbolSettings");
  return (
    <div data-toolbar-capsule className="relative h-[28px] shrink-0">
      <Dropdown
        width={440}
        panelClassName="tv-toolbar-menu"
        trigger={(open) => (
          <button
            type="button"
            id="marketx.agent.symbol-search-button"
            data-marketx-automation-id="marketx.agent.symbol-search-button"
            data-toolbar-control="symbol"
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={open}
            onMouseEnter={triggerProps.onMouseEnter}
            onMouseLeave={triggerProps.onMouseLeave}
            onFocus={triggerProps.onFocus}
            onBlur={triggerProps.onBlur}
            onPointerDown={triggerProps.onPointerDown}
            className="flex h-[28px] min-w-[128px] items-center rounded-[14px] bg-toolbar-capsule pl-3 pr-[34px] transition-colors hover:bg-toolbar-capsule-hover"
          >
            <span className="whitespace-nowrap text-sm font-semibold leading-[18px] text-toolbar-ink" title={tooltipOpen ? undefined : (symbol || "Symbol")}>
              {label}
            </span>
          </button>
        )}
      >
        {(close) => (
          <div>
            <div className="border-b border-terminal-border px-2.5 pb-2.5 pt-1">
              <input
                id="marketx.agent.symbol-search-input"
                data-marketx-automation-id="marketx.agent.symbol-search-input"
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={translate(language, "symbolSearch.placeholder")}
                className="h-10 w-full rounded-md border border-terminal-border bg-terminal-panel px-3 text-base text-ink outline-hidden placeholder:text-ink-faint focus:border-ink-muted"
              />
            </div>
            <SymbolSearchPanel
              groups={resultGroups}
              symbol={symbol}
              language={language}
              canUseTyped={canUseTyped}
              typedSpot={typedSpot}
              onSelect={(id) => {
                setSymbol(id);
                setQ("");
                close();
              }}
              onUseTyped={() => {
                if (!typedSpot) return;
                registerPublicSpotSymbol(typedSpot.provider, typedSpot.providerSymbol);
                setSymbol(typedSpot.id);
                setQ("");
                close();
              }}
            />
          </div>
        )}
      </Dropdown>
      {/*
        Trailing control inside the capsule. TradingView opens its instrument
        panel here (12 tabs); the equivalent reachable surface in this app is the
        chart settings dialog's instrument tab, so the control opens that instead of
        sitting inert. 32×28 pill inset from the capsule's right edge.
      */}
      <SymbolSettingsButton
        title={settingsTitle}
        onOpen={() => {
          setSettingsTab("symbol");
          setSettingsOpen(true);
        }}
      />
      {tooltipNode}
    </div>
  );
}
