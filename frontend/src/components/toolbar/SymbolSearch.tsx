"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import {
  getMarketSymbol,
  registerPublicSpotSymbol,
  type PublicSpotProvider,
} from "@/services/market-data/symbols";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { useAtomValue, useSetAtom } from "jotai";
import { symbolAtom, setSymbolAtom } from "@/store/chartStore";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { chartSettingsActiveTabAtom, chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { ExchangeLogo } from "@/components/chart/ExchangeLogo";
import { cleanExchangeName, formatCleanSymbol } from "@/components/chart/exchangeDisplay";

/** A typed exchange prefix selects the matching public spot provider. */
function publicSpotFromQuery(query: string): {
  provider: PublicSpotProvider;
  providerSymbol: string;
  id: string;
  label: string;
} | null {
  const value = query.trim().toUpperCase();
  const match = value.match(/^([A-Z]+):([A-Z0-9_-]{3,30})$/);
  const labels: Record<PublicSpotProvider, string> = {
    binance: "Binance Spot",
    bybit: "Bybit Spot",
    okx: "OKX Spot",
    bitget: "Bitget Spot",
    gate: "Gate Spot",
  };
  const providers: Record<string, PublicSpotProvider> = {
    BINANCE: "binance",
    BYBIT: "bybit",
    OKX: "okx",
    BITGET: "bitget",
    GATE: "gate",
  };
  const provider = match ? providers[match[1]] : "binance";
  if (!provider) return null;
  let providerSymbol = (match ? match[2] : value).replace(/\s+/g, "");
  const separator = provider === "gate" ? "_" : "-";
  if ((provider === "okx" || provider === "gate") && !providerSymbol.includes(separator)) {
    const quote = ["USDT", "USDC", "USD", "BTC", "ETH", "EUR"].find((asset) => providerSymbol.endsWith(asset));
    if (quote) providerSymbol = `${providerSymbol.slice(0, -quote.length)}${separator}${quote}`;
  }
  if (!/^[A-Z0-9_-]{3,30}$/.test(providerSymbol) || /^\d+$/.test(providerSymbol) || providerSymbol === "SPOT") return null;
  return { provider, providerSymbol, id: `${provider.toUpperCase()}:${providerSymbol}`, label: labels[provider] };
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
  const marketSymbols = useMarketSymbols();
  const language = useAtomValue(appLanguageAtom);
  const setSettingsOpen = useSetAtom(chartSettingsDialogOpenAtom);
  const setSettingsTab = useSetAtom(chartSettingsActiveTabAtom);
  const [q, setQ] = useState("");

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
    const order = ["Binance", "Bybit", "OKX", "Bitget", "MT5", "OANDA", "TwelveData"];
    return [...groups.entries()]
      .sort(([left], [right]) => {
        const leftIndex = order.indexOf(left);
        const rightIndex = order.indexOf(right);
        return (leftIndex < 0 ? order.length : leftIndex) - (rightIndex < 0 ? order.length : rightIndex) || left.localeCompare(right);
      })
      .map(([exchange, items]) => ({ exchange, symbols: items.slice(0, 35) }));
  }, [results]);

  const meta = getMarketSymbol(symbol);
  const label = formatCleanSymbol(symbol, meta?.providerSymbol) || "Symbol";
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: translate(language, "symbolSearch.placeholder"),
    placement: "bottom",
  });
  const settingsTitle = translate(language, "toolbar.symbolSettings");
  const { open: settingsTooltipOpen, tooltipNode: settingsTooltipNode, triggerProps: settingsTriggerProps } = useHoverTooltip({
    text: settingsTitle,
    placement: "bottom",
  });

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
          <SymbolResults close={close} q={q} setQ={setQ} resultGroups={resultGroups}
            typedSpot={typedSpot} canUseTyped={canUseTyped} />
        )}
      </Dropdown>
      {/*
        Trailing control inside the capsule. TradingView opens its instrument
        panel here (12 tabs); the equivalent reachable surface in this app is the
        chart settings dialog's instrument tab, so the control opens that instead of
        sitting inert. 32×28 pill inset from the capsule's right edge.
      */}
      <button
        type="button"
        data-toolbar-control="symbol-settings"
        aria-label={settingsTitle}
        title={settingsTooltipOpen ? undefined : settingsTitle}
        onMouseEnter={settingsTriggerProps.onMouseEnter}
        onMouseLeave={settingsTriggerProps.onMouseLeave}
        onFocus={settingsTriggerProps.onFocus}
        onBlur={settingsTriggerProps.onBlur}
        onPointerDown={settingsTriggerProps.onPointerDown}
        onClick={() => {
          setSettingsTab("symbol");
          setSettingsOpen(true);
        }}
        className="absolute right-0 top-0 isolate flex h-[28px] w-[32px] items-center justify-center rounded-full text-toolbar-ink before:absolute before:inset-0.5 before:-z-10 before:rounded-full before:bg-terminal-raised before:transition-colors before:content-[''] hover:before:bg-toolbar-capsule-hover"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true">
          <rect x="3.5" y="5.5" width="4" height="8" rx="0.5" />
          <rect x="10.5" y="6.5" width="4" height="6" rx="0.5" />
          <path d="M5.5 3.5v2m0 8v2m7-11v2m0 6v2" />
        </svg>
      </button>
      {tooltipNode}
      {settingsTooltipNode}
    </div>
  );
}

function SymbolResults({
  close, q, setQ, resultGroups, typedSpot, canUseTyped,
}: {
  close: () => void;
  q: string;
  setQ: (value: string) => void;
  resultGroups: { exchange: string; symbols: ReturnType<typeof useMarketSymbols> }[];
  typedSpot: ReturnType<typeof publicSpotFromQuery>;
  canUseTyped: boolean;
}) {
  const language = useAtomValue(appLanguageAtom);
  const symbol = useAtomValue(symbolAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  return (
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
      <div className="max-h-72 overflow-auto">
        {resultGroups.map((group) => (
          <div key={group.exchange}>
            <div className="sticky top-0 z-10 border-b border-terminal-border bg-terminal-raised px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              {group.exchange}
            </div>
            {group.symbols.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  setSymbol(s.id);
                  setQ("");
                  close();
                }}
                className={
                  "flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left transition-colors hover:bg-terminal-hover" +
                  (s.id === symbol ? " bg-toolbar-active" : "")
                }
              >
                <ExchangeLogo provider={s.provider} exchange={s.exchange} size={15} />
                <span className="min-w-0 truncate text-sm font-semibold text-ink">{formatCleanSymbol(s.id, s.providerSymbol)}</span>
                <span className="ml-2 truncate text-xs text-ink-muted">{s.name}</span>
                <span className="ml-auto shrink-0 rounded-sm bg-terminal-hover px-1.5 py-0.5 text-xs uppercase text-ink-muted">
                  {s.exchange}
                </span>
              </button>
            ))}
          </div>
        ))}
        {canUseTyped && (
          <button
            type="button"
            data-testid="symbol-search-use-typed"
            onClick={() => {
              if (!typedSpot) return;
              registerPublicSpotSymbol(typedSpot.provider, typedSpot.providerSymbol);
              setSymbol(typedSpot.id);
              setQ("");
              close();
            }}
            className="flex min-h-10 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-terminal-hover"
          >
            <Plus size={15} strokeWidth={1.6} className="shrink-0 text-ink-muted" />
            <span className="min-w-0 truncate text-sm font-semibold text-ink">
              {translate(language, "symbolSearch.useSymbol", {
                symbol: typedSpot?.providerSymbol ?? "",
              })}
            </span>
            <span className="ml-auto shrink-0 rounded-sm bg-terminal-hover px-1.5 py-0.5 text-xs uppercase text-ink-muted">
              {typedSpot?.label}
            </span>
          </button>
        )}
        {resultGroups.length === 0 && !canUseTyped && (
          <div className="px-3 py-4 text-center text-xs text-ink-faint">
            {translate(language, "symbolSearch.noMatches")}
          </div>
        )}
      </div>
    </div>
  );
}
