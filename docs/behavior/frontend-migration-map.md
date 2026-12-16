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

### December 16 reconciliation against MarketX at f415ea3

At f415ea3 all 11 paths were absent under those names. Comparing the listed
reference files to a18f9762 with CR at line ends ignored found no content
differences. Keep these distinctions when planning acceptance work.

| Reference group | Current evidence and disposition |
| --- | --- |
| nativeTimeGrid and its test | MarketX uses time-scale marks. The three cases in components/chart/runtime/useChartPresentation.test.ts check grid ownership, style and viewport preservation. Do not layer the old bar-index grid on top. |
| exchangeLogoAssets, its test and binance.svg | components/chart/ExchangeLogo.tsx draws Binance inline. Conflicting provider and exchange names, fallback branding and icon parity still need checks. |
| publicExchangeUpstream | The old helper launches curl via Node. It belongs outside the frontend. The browser path in services/market-data/publicExchangeData.ts still expects a same-origin handler. No live proxy was verified. |
| monthlyVolumeRanking and publicExchangeData tests | Four of five reference cases failed at f415ea3. After the follow-up fix all five passed offline. New tests at the two original paths check cache versions, Reality exclusion, venue turnover including zero and 100 versus 1,000 bar page limits. Live venue behavior remains unverified. |
| Three watchlist tests | components/watchlist/watchlistProjection.test.ts covers section ordering, collapse, virtualization and quote sorting. Warm-cache reuse, linear membership checks, read-only bypass and exact provider lookup versus alias fallback still need dedicated coverage. |

## Runtime boundary

The Vite entry mounts X's desktop terminal,
toolbars, drawing rail, sidebars, chart, and dialogs through a Vite-only wrapper
and X's globals.css. The wrapper omits GlobalRuntime and its backend/auth/data
bootstrap; an uninitialized workspace remains empty and no market bars or quotes
are fabricated. This is a frontend-only phase: do not implement a backend today.
Native Tauri validation is outside this milestone. In development,
when no explicit API base is configured, legacy API requests stay on the Vite
origin, where no API handler is installed; they do not reach localhost:8080.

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

## Proposed dependency order

1. Reconcile the inventory above and map dependencies and runtime boundaries without dropping modules.
2. In a later owner-authorized backend phase, keep the Tauri shell command
   boundary and adapt the Next.js entry and browser-only assumptions in thin
   slices. Backend work is out of scope for the current frontend milestone.
3. Move durable settings and workspace state behind Tauri commands, preserving
   existing X user data and migrating old storage keys explicitly.
4. Bring over real market state, history, and realtime lifecycle; never seed
   product UI with sample bars or quotes.
5. Integrate X's chart runtime and viewport behavior, then indicators and
   overlays, retaining its measured visuals.
6. Migrate drawing tools, replay, alerts, Pine, and trading surfaces against
   explicit kernel command contracts and their required data.

## Unresolved decisions

- How direct public WebSocket events reach the kernel-owned store while shell/kernel communication remains Tauri `invoke` only.
- Whether public historical REST calls go directly to the exchange or through a Rust command. The archived same-origin proxy is excluded.
- Provider health semantics, stale-quote threshold, retained values, and stale UI. Do not invent thresholds or collapse provider states.
- Concrete Tauri command/schema contracts for market data, settings, watchlist, drawings, replay, alerts, and trading. Keep durable application state in the kernel.

## Current Vite preview data boundary

The ordinary Vite route mounts X's terminal without backend/auth bootstrap and without generated candles or quotes. The explicit development query `?marketxPreview=binance-ethusdt` loads 100 real Binance ETHUSDT 15-minute candles from the public Binance market-data host. A display-only gate exposes that nonempty series in the mounted chart pane while `workspaceReady` remains false; history/auth/backend startup stays disabled. Edge verified the candles and both axes. See [status](../../STATUS.md) for axis checks and their limits.
