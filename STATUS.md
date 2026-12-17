# Project status

Updated 2026-12-17. This milestone covers the Vite frontend in Ubuntu WSL
and the Edge preview. The [handoff](docs/development/frontend-handoff.md)
lists the commands, supported transports and browser acceptance inventory.
See the [migration map](docs/behavior/frontend-migration-map.md) for the
owner reference and the [error log](docs/development/error-log.md) for history.

## Current behavior

- The public preview supports Binance, Bybit, OKX, Bitget and Gate spot
  catalogs. Retry failed catalogs independently and keep candle and quote
  health separate. Both Vite servers provide the bounded public GET route.
  Gate pagination uses seconds and excludes the cursor.
- Search, reordering and advanced watchlist views use the active market.
  Previous close uses a completed daily candle. Earnings, dividends and
  news stay disabled. Controlled remote tests cover partial catalogs,
  selection ordering and deletion during creation.
- The object tree and viewport history preserve the originating pane.
  Switching panes clears stale crosshair details. The redraw callback
  regression covers both ref invocation and detached cleanup.
- Local alerts restore and evaluate in an open page. Simulated trading uses
  matching chart data. Live execution, broker connectivity, durable server
  storage, background notification delivery and native Tauri integration
  remain outside this verification. Custom source editing remains available
  without backend activation.

## Verification snapshot

The December 17 build after the renderer, trading and source-panel splits
passed both TypeScript programs, 200 Vitest tests and 1,764 inherited Node
tests. Eleven retired Node checks were skipped. The 36 guardrail tests
passed. The scan covered 1,445 source files with 0 errors and 406 warnings.
All seven former hard file-length exceptions have been removed. There are
145 unchanged historical functions over 120 lines and 183 functions in
the review range. These totals describe this checkpoint only.

The initial JavaScript asset fell from 3,039.83 kB to 2,603.76 kB
(885.24 to 780.41 kB gzip). The trading workspace, advanced watchlist
and secondary dialogs load separately. The main asset still exceeds
Vite's 500 kB warning threshold.

### Local Edge observations

The comparison used the pre-repair working build and the December 17 build
on the same loopback preview. Three alternating warm loads per version used
a temporary observer outside the product. Median times in milliseconds were

| Marker | Earlier | Updated |
| --- | ---: | ---: |
| First contentful paint | 36 | 32 |
| First chart canvas attached | 130 | 126 |
| Two animation frames after shell and canvas appeared | 146 | 146 |
| Chart style menu click to second animation frame | 13 | 9 |

These timings measure DOM and frame milestones. They do not measure the
arrival of exchange data. Cache effects and sample size preclude a general
speed claim.

BrowserYDJ in Edge displayed ETHUSDT 15m in development. Choosing 1Y
retained the interval. The production preview showed chart candles and the
style, price-axis, comparison and trading menus. Earlier December 17
checks covered two panes, crosshair movement, wheel zoom, the data window,
object visibility and undo, chart settings and the advanced watchlist.
The observed Binance previous close matched its prior daily candle.
Two live Gate pages had consistent one-minute spacing across the seam.
These spot checks do not establish full browser parity or all venue paths.

## Open verification

- Complete the remaining browser scenarios in the handoff. Keyboard,
  touch, alternate viewport sizes and service-dependent fixtures require
  capabilities beyond the current mouse checks. The operational MT5 test
  has not run.
- The indicator catalog needs a backend service. Without an explicit backend
  the preview reports the missing connection locally. A configured catalog
  remains outside the local verification scope.
- Continue splitting historical functions by responsibility. Preserve
  the guardrail thresholds and review each remaining exception.
