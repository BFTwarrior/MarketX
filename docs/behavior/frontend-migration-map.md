# Frontend migration map

## Reference and migration inventory

Use the owner's read-only frontend at `F:\项目\MT5-trading view（旧项目）\源码\MarketLens\frontend`.
Here X means this frontend. Source and test paths below are relative to its
`src` and `tests` directories. See [reference rules](../../AGENTS.md#frontend-reference).
Follow confirmed owner decisions and compare current implementations before
changing behavior. Preserve measured icons, placement and blue accent (#2962ff).

On 2026-12-16 the old checkout was at `a18f9762`. The earlier inventory
used `3b484e9`. Comparing tracked reference paths with the MarketX working
tree at `eb4908b` found these paths absent under their original names:

| Area | Reference paths | Paths to reconcile |
| --- | ---: | --- |
| src | 777 | components/chart/exchangeLogoAssets.ts, components/chart/nativeTimeGrid.ts, services/market-data/publicExchangeUpstream.ts |
| tests | 473 | chart/exchangeLogoAssets.test.ts, chart/nativeTimeGrid.test.ts, market-data/monthlyVolumeRanking.test.ts, market-data/publicExchangeData.test.ts, watchlist/watchlistAvailability.test.ts, watchlist/watchlistProjection.test.ts, watchlist/watchlistQuoteSelection.test.ts |
| public | 8 | exchanges/binance.svg |

Check for replacements, renamed files and deliberate exclusions before
claiming parity or importing anything. This inventory compares paths only.
Do not restore the legacy proxy or backend.

### Current reconciliation

The 11 path differences above describe an earlier checkout. They are not a
list of files to copy into MarketX. The reference checkout can contain local
edits, so check behavior against the selected source before using commit history.

| Reference group | Current evidence and disposition |
| --- | --- |
| nativeTimeGrid and its test | MarketX uses time-scale marks. The presentation tests check grid ownership, style and viewport preservation. Keep the old bar-index grid out. |
| exchangeLogoAssets, its test and binance.svg | ExchangeLogo reads local SVG assets for Binance, Bybit, OKX, Bitget, Gate and KuCoin. A logo alone does not establish venue support or verified branding. |
| publicExchangeUpstream | The archived Node helper launches curl. MarketX uses a bounded, read-only Vite handler in development and preview. No Next service is required. |
| monthlyVolumeRanking and publicExchangeData tests | Coverage at the original test paths includes versioned cache behavior, venue turnover, pagination limits and Gate timestamps. See the status for live checks. |
| Three watchlist tests | MarketX checks projection, sorting, section visibility, subscriptions and search in src and remote consistency under tests/watchlist. Keep exact alias, cache and read-only parity separate from those results. |

## Runtime boundary

The Vite entry mounts DesktopTerminal with the chart, toolbars, drawing rail,
sidebars and on-demand dialogs. The entry omits the archived authentication
and server bootstrap. The public exchange route is available on both Vite
servers. Custom data feeds require a backend session. Local alert evaluation
and simulated execution run only within their supported frontend scope.
See the [handoff](../development/frontend-handoff.md) for operational limits.

## Verified behavior references

- **Workspace and chart controls:** `components/Terminal.tsx`, `components/layout/`, `components/toolbar/`, `components/chart/settings/`. Scenarios: `browser/chartLayoutWorkspace.spec.ts`, `browser/chartAxisContextMenus.spec.ts`, `browser/chartTimeNavigationBehavior.spec.ts`, `browser/chartSettingsDialog.spec.ts`, `browser/chartStyleMenu.spec.ts`.
- **Symbols, intervals, history, realtime:** `hooks/useMarketData.ts`, `hooks/useQuote.ts`, `services/market-data/`, `components/toolbar/TimeframeSelector.tsx`. Verified candidate behaviors and caveats are summarized in `docs/behavior/market-data.md`; representative tests include `chart/marketSymbols.test.ts`, `chart/chartTimeframePersistence.test.ts`, `chart/historyPolicy.test.ts`, `chart/mt5HistoryFreshness.test.ts`, `market-data/timeframeAggregation.test.ts`, and `market-data/binanceProvider.test.ts`.
- **Watchlist:** `components/watchlist/`; see `watchlist/watchlistSort.test.ts`, `watchlist/watchlistProjection.test.ts` (old checkout only), and `chart/marketDataStoreSubscriptions.test.ts`. The behavior spec records provider-qualified lookup, row-level subscriptions, optional quote fields, and stable quote sorting.
- **Chart runtime and drawings:** `components/chart/runtime/`, `components/chart/interaction/`, `components/chart/drawing/engine/`, `components/chart/drawing/interaction/`, `components/chart/drawing/renderer/`, `components/chart/drawing/settings/`, and `components/chart/drawing/tools/plugins/`. See `browser/chartGridZoom.spec.ts`, `browser/chartHoverFeedback.spec.ts`, `browser/chartViewportSync.spec.ts`, `drawing/adapterBehavior.test.ts`, `drawing/allToolAdapterContract.test.ts`, `drawing/creationGesture.test.ts`, `drawing/drawingCoordinates.test.ts`, `drawing/selectionSession.test.ts`, `drawing/transformSession.test.ts`, `drawing/commandHistory.test.ts`, `drawing/drawingCodec.test.ts`, and `browser/drawingInteractions.spec.ts`.
- **Replay, alerts, Pine, trade, dialogs:** modules are under `components/replay/`, `components/alerts/`, `components/pine/`, `components/trade/`, `components/settings/`, and `components/ui/`. Representative evidence: `browser/replayToolbarParity.spec.ts`, `alerts/alertConditions.test.ts`, `architecture/pineIndicatorBoundary.test.ts`, `trade/orderTicketInteraction.test.ts`, `ui/colorPickerModel.test.ts`, `ui/localization.test.ts`, and `ui/nativeDialogBoundary.test.ts`.

Use X to verify inherited behavior within the reference rules above.
Tests, X documentation, and archive scenarios are supporting evidence and may
be wrong or stale. Compare conflicts against current code; after confirming a
test discrepancy, correct the test rather than changing code to satisfy an
unverified expectation. Preserve owner-compared icons and pixel placement,
verified interactions, and existing presentation, including the blue accent
(#2962ff); violet is not the primary or brand color. Unify only inconsistent
styling. Maintain the one-folder structure for future drawing tools and
candlestick patterns without forcing a wholesale reshuffle of X's implementation.

## Next integration work

1. Check remaining visual and interaction differences against the reference.
2. Keep the frontend public preview separate from native desktop transport.
3. When backend work is authorized, define Tauri commands, durable settings,
   workspace migration and command contracts for the existing surfaces.
4. Verify each data source and recovery path with its own environment.

## Unresolved decisions

- How direct public WebSocket events reach the kernel-owned store while shell/kernel communication remains Tauri `invoke` only.
- Whether public historical REST calls go directly to the exchange or through a Rust command. The archived same-origin proxy is excluded.
- Provider health semantics, stale-quote threshold, retained values, and stale UI. Do not invent thresholds or collapse provider states.
- Concrete Tauri command/schema contracts for market data, settings, watchlist, drawings, replay, alerts, and trading. Keep durable application state in the kernel.

## Current Vite preview data boundary

The development-only query `?marketxPreview=binance-ethusdt` requests real Binance ETHUSDT
15-minute candles. The matching series can appear before workspace readiness.
The ordinary entry supports public market selection. Neither route generates
fallback market data. See [status](../../STATUS.md) for acceptance limits.
