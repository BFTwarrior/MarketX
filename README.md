# Market X

**A TradingView-class charting and trading platform — deep charts, Market Replay, risk management and multi-account MT5 execution in one workspace.**

Market X is an independently developed build derived from [MarketLens](https://github.com/DEVfancybear/MarketLens) by [DEVfancybear](https://github.com/DEVfancybear), extended with a compiler-oriented Pine engine, a refactored drawing-interaction layer, a completed managed MT5 worker chain, and a long series of race fixes backed by an expanded test suite. Discussion with upstream: [DEVfancybear/MarketLens issue #1](https://github.com/DEVfancybear/MarketLens/issues/1).

## Highlights

- **Drawing interaction architecture** — chart interaction and drawing interaction stay independent, and control-point rendering is its own layer, measured against the real TradingView UI (anchor radius, midpoint size, hover halo). House rule: no conditional patches for drawing bugs — a fix that causes an interaction regression gets refactored, not patched over.
- **Pine engine, compiler-oriented** — the Pine compiler is split into feature modules with a built-in indicator manifest, instead of a runtime-oriented evaluator.
- **Managed MT5 worker** — the execution path that is currently paused upstream is completed here: bare-metal/VM worker installation, image automation, a Windows Credential Manager adapter with fail-closed startup probes, and production readiness gates. Broker and MT5 credentials never reach the browser; the backend guards them and refuses to start when a probe fails.
- **Race fixes and test coverage** — deterministic fixes with regression tests for watchlist sync, Replay pause, canvas resize, Pine runtime scope and history-merge scheduling; 468 frontend test files and three extra CI checks (tool-import manifest, `"use client"` directive placement, unit-test aggregate).
- **TradingView parity by measurement** — parity is verified against the real TradingView UI via CDP (pixel dimensions, design tokens, glyph paths), and intentional deviations are documented rather than hidden.
- **Localization** — Simplified Chinese is the baseline UI language; five locales (en / ja / vi / zh / zh-TW) are gated in CI by an 810-key completeness check.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16.3.1, React 19, TypeScript 6.0.2, Lightweight Charts 5.2.0 |
| Backend | Go 1.26.5, PostgreSQL (forward-only migrations) |
| Execution | MT5 bridge (market data, session, streaming) + managed worker chain |
| Testing | Frontend unit/architecture suites, Go test suites, CI consistency gates |

## Repository contents

The full source tree of the 2026-12-03 working-tree snapshot lives directly in this repository:

| Path | What it is |
|---|---|
| `frontend/` | Next.js 16 / React 19 / TypeScript frontend — charting engine, drawing tools, Pine compiler UI |
| `backend/` | Go backend — APIs, Pine runtime, MT5 bridges, database migrations |
| `docs/` | Design notes, runbooks, security and architecture documents |
| `tools/` | Managed MT5 worker install/readiness helpers and other tooling |
| `PR-LIST.md` | Pieces that can be split into small, independently landable PRs for upstream, with ground rules and honest flags |
| `LICENSE` | MIT License (same as upstream) |

The original snapshot zip remains available as an asset of Release v0.1.0.

## Snapshot

- Date: 2026-12-03 (Asia/Shanghai)
- Branch: `feat/race-fixes-ci-coverage`
- Baseline: `d1a17216` (262 tracked modifications + 137 untracked files relative to it)
- SHA256: see `SHA256SUMS.txt`
- This is a working-tree snapshot, not a clean release. No `.git`, no real `.env` files, keys, certificates, database dumps or logs are included — only `.env.example`-style templates.

## Relationship to upstream

Market X shares its foundation with MarketLens and diverges in the areas listed under Highlights. Two points need coordination before any direct merge:

- The Go module is renamed to `github.com/marketx/backend` and the product to Market X.
- Migration `0043` in this build has different content than upstream's `0043` (this build also adds `0044`).

See `PR-LIST.md` for the pieces offered as focused PRs, in the order suggested.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 DEVfancybear for the upstream MarketLens code; Market X is a derivative work distributed under the same license.
