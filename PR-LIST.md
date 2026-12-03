# PRs I can split out for upstream — MarketLens (BFTwarrior's branch)

Prepared 2026-12-04. Based on a file-level comparison between my working-tree snapshot (branch `feat/race-fixes-ci-coverage`, baseline `d1a17216`) and current upstream master, cross-checked against upstream's own lessons notes.

## Ground rules for every PR

1. Each PR is based on **current upstream master**, not my old baseline — upstream has landed a lot since (watchlist rewrite, Fibonacci tool family, mobile).
2. Each PR excludes my Go module rename (`marketx`) and my migrations 0043/0044 (number collision with upstream's 0043 — needs coordination first).
3. Line endings normalized to LF.
4. One concern per PR, each with a failing reproduction / regression test where it fixes a bug.

## Batch 1 — small, independent, near-zero conflict

### PR-1 Drawing-tool import manifest: generation + CI check
- Adds `frontend/scripts/gen-tool-imports.mjs`, the generated `pluginImports.generated.ts`, a one-line change in `adapters.ts`, and a `check:tool-imports` CI step.
- Why it helps: the hand-maintained import list (~42 side-effect imports in one shared file) conflicts whenever two tools are added in parallel, and a forgotten registration fails silently. The generator turns "forgot to register my tool" into a loud build failure — any unclassified new file in `plugins/` breaks the build until someone classifies it.

### PR-2 `"use client"` directive-placement static check
- Adds `tests/architecture/directivePlacement.test.ts`, a `check:directive-placement` script, and a CI step.
- Why it helps: Turbopack ignores a misplaced `"use client"` and `tsc` never looks at directives; the webpack build that does catch it costs ~90s per run. This static check is the only cheap guard.

### PR-3 Test path-alias shim + aggregate `test:unit` entry
- Adds `tests/shims/pathAliases.ts`, wires `--require` into the `test:*` scripts, adds a `test:unit` aggregate (10 test directories, fails if it collects 0 files), and a CI step.
- Why it helps: upstream's lessons note that drawing plugins must use relative imports for runtime values because the `@/` alias is not rewritten in the CommonJS test build. The shim removes that constraint, and `test:unit` brings the unit suites that CI currently doesn't run under a gate.

## Batch 2 — single-point race / bug fixes (each with reproduction + regression tests)

### PR-4 History response overwriting realtime candles
- Shared candle-merge helpers (OHLC normalization, merging late history with already-received live candles) + a `PriceChart` update rule (`series.update()` only when the candle-array prefix is unchanged, otherwise `setData()`) + `test:chart` regressions.
- Symptom fixed: a late history response overwrites newer forming candles; candles visually disappear until a hard refresh.

### PR-5 Indicator runtime-scope race (blank indicator panes)
- Recompute the active scope snapshot on every chart render so live history generations are observed immediately, preserving Set identity when effective scopes are unchanged.
- Symptom fixed: after MT5 replaces/hydrates its live history window, RSI or any backend indicator pane stays empty (correct height, data present, but the chart keeps the previous history-generation scope and filters the new result out) until another market render happens.

### PR-6 Replay pause race
- Pause becomes an idempotent safety command that can apply to the latest backend session state; pausing during a high-speed candle burst freezes the exact rendered frame instead of canceling animation and revealing the remainder via a full `setData()`; optimistic status/speed overrides with stale-response protection; incident doc + regression tests (stale pause versions, optimistic reconciliation, final-value debounce, step accumulation).

## Batch 3 — medium-sized, worth aligning on direction first

### PR-7 Drawing control-point rendering layer
- Adds `drawing/renderer/controlPoints.ts` (~180 lines: anchor radius 6, midpoint 4, 20% hover halo, pressed stroke — all measured from real TradingView) + `deepentropyControlPoints.ts`, and switches ~8 call sites (`drawingRenderer`, `CanvasRenderer`, pointer session, line geometry, …) to the shared layer.
- Why it helps: upstream is adding Fibonacci tools one by one; a shared control-point layer gives every new tool identical, TV-measured handles instead of per-tool re-derivation.
- Honest flag: my own real-device acceptance for trend-line control points is not finished yet; I will complete that before sending this PR.

### PR-8 Static scene cache
- Adds `drawing/renderer/staticSceneCache.ts` (~378 lines): cache the parts of the drawing scene that don't change with pointer movement instead of repainting everything every frame. Best landed right after PR-7.

### PR-9 Watchlist layout sync race (frontend queue + backend row lock)
- Frontend: serialize full-layout writes per watchlist (`watchlistSyncQueue` / `watchlistSyncCore`), different watchlists stay independent, later writes continue after a failure. Backend: lock the owned watchlist row before the layout transaction deletes/reinserts symbols, preventing `UNIQUE (watchlist_id, symbol)` 500s under overlapping requests.
- Flag: upstream just rewrote the watchlist, so this one needs adaptation onto the new structure — highest rebase cost of the list.

## Deliberately not on this list

- **Pine built-in manifest check**: the idea (completeness gate for built-in indicators) may be useful, but my route is compiler-oriented and upstream's is runtime-oriented — the code doesn't transplant.
- **Managed MT5 worker chain** (`tools/`, image automation, readiness gates): a direction difference, not a patch — upstream has it paused. Happy to discuss if you ever restart it.
- **Alert model v2 + migration 0044**: blocked on the 0043 collision.
- **Five-language i18n completeness gate**: my baseline is Simplified Chinese; upstream leads with Vietnamese/English and a different locale layout.
