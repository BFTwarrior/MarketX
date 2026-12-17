# Market Data Behavior Specification

Scope: this document records target architecture rules and verified market-data behavior from the legacy archive as candidate requirements. Use the owner's frontend for existing behavior. Keep the target transport boundary below.

## Current Vite behavior

The [handoff](../development/frontend-handoff.md) specifies public endpoints,
request limits and retry behavior for development and preview. The same-origin
route is implemented in Vite. The archived Next route is excluded. Neither the
desktop kernel nor a custom feed server runs in this preview.

- Binance, Bybit, OKX, Bitget and Gate spot catalogs can recover independently.
  A partial catalog must never be used to remove valid remote watchlist entries.
- Gate candle timestamps and page cursors use seconds. Historical pages exclude
  the cursor. Aggregate Gate 3m and 2H and Bitget 2H from smaller supported bars.
- Quote and candle failures remain distinct. A fresh quote cannot clear a failed
  candle subscription. Keep retained quote age separate from transport health.
- Previous close comes from the last completed daily bar. Leave it unavailable
  without a reference bar. A rolling 24-hour open cannot supply that value.
- Remote selection writes preserve the final selection. Deletion during creation
  requires cleanup after the create response. Remote tests use controlled clients.

## Target boundary

- The Rust kernel owns the market-data store, chart computation, MT5 data path, and persistence. The React shell handles presentation and interaction and communicates with the kernel through Tauri `invoke` only. There is no Go backend, sidecar, or local HTTP service. See `AGENTS.md` and `docs/founding-charter.md` in the target repository.
- Public exchange WebSocket connections are initiated directly from the frontend to the exchange. They must not be routed through a local server. The charter also assigns the central market-data store to the kernel, but does not yet specify how directly received public WebSocket events enter that store. Keep this interface as an explicit design decision.
- MT5 quotes and history come from the kernel. The shell must not connect to the terminal or reuse the archived Go service endpoints.
- Do not fabricate quotes or candles. Maintain one stream per symbol and one central market-data store.

## Verified archive behavior candidates

### Symbol, timeframe, and history

- Public spot symbols use provider-qualified IDs such as `BINANCE:BTCUSDT`; this keeps them distinct from broker symbols with the same ticker. Public preview symbols remain selectable before the exchange catalog loads. Evidence: `frontend/src/services/market-data/symbols.ts` and `frontend/tests/chart/marketSymbols.test.ts`.
- A symbol or timeframe change selects that market and loads history. A cached series can paint immediately while history is revalidated in the background. On a cold selection, history is seeded before realtime candles are subscribed. Evidence: `frontend/src/hooks/useMarketData.ts`.
- Custom intervals are valid only when they are positive whole-bar widths that the source can build. The default catalog omits 2m and 10m, while the custom interval flow accepts them when supported. Missing-source intervals are disabled. Persisted invalid or unavailable values fall back to 15m. Evidence: `frontend/src/components/toolbar/TimeframeSelector.tsx`, `frontend/src/components/toolbar/timeframeSelectorModel.ts`, and `frontend/tests/ui/timeframeSelectorModel.test.ts`, `frontend/tests/chart/chartTimeframePersistence.test.ts`.
- Aggregation uses real source candles and UTC-aligned buckets. Missing source bars must not produce partial or synthetic candles. Evidence: `frontend/src/services/market-data/timeframeAggregation.ts`, `frontend/tests/market-data/timeframeAggregation.test.ts`, and `frontend/tests/market-data/historicalAggregation.test.ts`.

### Realtime and MT5 history authority

- In archive `a18f976`, Binance chart candles use direct exchange WebSocket URLs. Binance also has REST fallback behavior. Bybit, OKX, and Bitget are currently handled by `PublicExchangeProvider`, which polls read-only REST endpoints every five seconds; it is not a WebSocket provider. Evidence: `frontend/src/services/market-data/providers/BinanceProvider.ts` and `frontend/src/services/market-data/providers/PublicExchangeProvider.ts`.
- MT5 ticks carry bid/ask quote snapshots and must not be converted into candles. Chart candles come from MT5 rates/history. A stale, pending, exhausted, errored, or explicitly unknown MT5 history window is not authoritative and must not be published as the chart's latest window. Cached usable chart data may remain visible during a background refresh failure. Evidence: `frontend/src/services/market-data/MarketDataService.ts`, `frontend/src/hooks/useMarketData.ts`, `frontend/tests/chart/mt5HistoryFreshness.test.ts`, `frontend/tests/chart/historyPolicy.test.ts`, and `frontend/tests/chart/historyRefreshRetryPolicy.test.ts`.
- A late Binance REST fallback response after disconnect must not publish into the store. Evidence: `frontend/tests/market-data/binanceProvider.test.ts`.

### Watchlist quote projection

- Public spot rows resolve quotes by exact provider-qualified symbol keys. Legacy broker symbols retain alias resolution. Each row reads one symbol's quote so an unrelated symbol update does not rerender every row. Evidence: `frontend/src/components/watchlist/watchlistModel.ts`, `frontend/src/hooks/useQuote.ts`, and `frontend/tests/chart/marketDataStoreSubscriptions.test.ts`. The public quote-selection test, `frontend/tests/watchlist/watchlistQuoteSelection.test.ts`, was added in a18f976.
- Watchlist rows show last price, change, and change percent; expanded details can show day range, volume, and bid/ask when present. Quote-based sorting uses a cached projection so a tick does not continuously reshuffle the list. Evidence: `frontend/src/components/watchlist/watchlistRows.tsx`, `frontend/src/components/watchlist/watchlistProjection.ts`, and `frontend/tests/watchlist/watchlistProjection.test.ts` (a18f976-only) and `frontend/tests/watchlist/watchlistSort.test.ts`.

## Archived transports to exclude

- Do not reuse the Go-backed MT5 paths `/api/v1/mt5/symbols`, `/api/v1/mt5/history`, or `/api/v1/mt5/stream`, including `apiWebSocketUrl("mt5/stream")`. Archived sources: `frontend/src/services/api/client.ts`, `frontend/src/services/api/resources/mt5Api.ts`, `frontend/src/services/market-data/providers/Mt5Provider.ts`, and `frontend/src/services/market-data/HistoricalDataService.ts`.
- Do not reuse the Next server routes `/api/market-data/public-exchange` or `/api/market-data/custom`. They are local HTTP proxy paths. Archived sources: `frontend/src/app/api/market-data/public-exchange/route.ts`, `frontend/src/app/api/market-data/custom/route.ts`, `frontend/src/services/market-data/publicExchangeData.ts`, and `frontend/src/services/market-data/customDataClient.ts`.
- In `a18f976`, `frontend/tests/market-data/historyRequestFlight.test.ts` explicitly asserts that browser Binance history requests go through the same-origin `/api/market-data/public-exchange` route. That assertion describes the archived web app and conflicts with the target desktop boundary; it is not a target acceptance requirement.

## Archived freshness and health gaps

- `useQuote` filters invalid or non-positive prices but applies no quote-age limit. Quotes retain their source timestamp in the store and are not cleared on provider disconnect, so the watchlist can keep showing an old quote without identifying it as stale. No stale-quote threshold or display rule is defined by the archive tests.
- The archived aggregate connection status reports `connected` when any active provider is connected. A disconnected provider can therefore be obscured while another provider remains connected. The archived UI does not establish a per-provider or per-symbol health contract.
- Do not invent age thresholds. Define quote-age presentation, retained-value behavior, and provider-level health before implementing these states.

## Open transport decisions

- Specify how direct public WebSocket events reach the kernel-owned store while preserving the shell/kernel `invoke` boundary.
- Specify public historical REST transport. The target charter requires direct public WebSockets and forbids a local HTTP service, but does not decide between browser-to-exchange REST and a Rust kernel command for public history. Any choice must avoid the archived Next proxy route.
- Specify per-provider connection state, reconnect presentation, and stale-quote behavior, including user-visible age or stale labeling where required. Do not add guessed thresholds.

## Source and version notes

- The [reference frontend](frontend-migration-map.md) was at `a18f9762` on 2026-12-16. Its Next routes and Go services remain outside the target runtime.
- The earlier inventory used `3b484e9`. Its Binance fallback called REST directly. The later reference uses `fetchBinanceKlinePage` in both BinanceProvider and HistoricalDataService. MarketX at `eb4908b` does not call that helper in those files.
- The later reference includes same-origin history checks and watchlist projection, quote-selection and availability tests. See the migration inventory before claiming equivalent coverage.
