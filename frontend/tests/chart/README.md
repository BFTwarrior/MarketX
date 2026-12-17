# Chart Tests

This folder contains cloneable TypeScript tests for chart-level behavior that
does not need a browser.

From `frontend` under Ubuntu WSL with Node 24.15 and installed dependencies, run

```bash
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test "tests/chart/**/*.test.{ts,mjs}"
```

Use `npm test` for Vitest and the full inherited Node suite. See the
[frontend handoff](../../../docs/development/frontend-handoff.md) for browser
scope and [current results](../../../STATUS.md) for acceptance evidence.

The smaller `npm run test:chart` selection also includes architecture cases.

Full folder coverage includes

- bottom time-toolbar range shortcut math,
- TradingView-like chart visual profile margins, candle palette, initial
  density, and right-offset defaults,
- viewport-stability options that prevent whitespace replacement from snapping a user-panned chart,
- `All` shortcut dispatch sentinel,
- nearest loaded candle lookup for `Go to`, explicit out-of-window detection,
  and the no-tail-clamping invariant,
- logical range centering that preserves the current zoom span,
- candle series merge/update planning for REST-history vs realtime races, including stale MT5
  refresh-tail detection,
- candle data-window reset policy for symbol/timeframe changes whose timestamps
  overlap, same-market history prepends, and disjoint replacements,
- custom Pine `request.security()` cache-key policy for MT5 same-window OHLC refreshes,
- local date/time draft parsing,
- fixed Monday-first calendar grid generation.
- viewport-controller write attribution and no-op dedupe,
- price-scale gesture activation, public visible-range scaling, missed-release
  recovery, repeated drag cleanup, and multi-pane auto-scale reset,
- responsive half-plot deep-zoom limits derived from the live plot width across
  compact mobile and wide desktop layouts,
- crosshair time normalization to UTC timestamps.
- Replay cutoff normalization, session-isolated runtime cache keys, and causal
  fallback behavior during forward navigation and rewind,
- indicator series/label projection clipping and discrete histogram boundary
  handling.

Keep browser/visual assertions out of this folder. Pure chart math belongs here;
DOM rendering and pointer interaction should use a separate browser test suite.

The inherited `tests/browser/chartViewportSync.spec.ts` describes crosshair
movement across panes, wheel zoom, repeated pan, cancelled and repeated
price scaling, autoscale reset, pane resize and history prepend. Verify
interactions through BrowserYDJ separately from the Node selection.
