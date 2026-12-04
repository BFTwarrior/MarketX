# Market X

**A TradingView-class charting and trading platform — deep charts, a Pine scripting engine, Market Replay, and multi-account MT5 execution in one workspace.**

Market X is a full-stack trading workstation built around one principle: parity with professional charting tools is something you *measure*, not something you eyeball. The charting surface, drawing tools and interaction details are verified against real reference UIs down to pixel dimensions, design tokens and glyph paths, and every behavioral fix ships with a regression test.

## Features

- **Charting & drawing tools** — a complete drawing suite (trend lines, channels, Fibonacci tools, Gann tools, patterns, Elliott waves and more) built on a dedicated interaction architecture: chart interaction and drawing interaction stay independent, and control-point rendering is its own layer with measured anchor/midpoint geometry and hover behavior.
- **Pine engine** — a compiler-oriented Pine implementation, split into feature modules with a built-in indicator manifest, plus a Go-side Pine runtime for backend evaluation.
- **Market Replay** — bar-by-bar replay with its own backend clock, trading simulation and session state.
- **Alerts** — a v2 alert model with technical targets, expiration/arming controls and idempotent event delivery on every trigger path.
- **MT5 connectivity & execution** — market-data streaming, session management and an execution platform with a managed worker chain (bare-metal/VM installation, image automation, readiness gates), a trade copier, and a prop-firm risk guard.
- **Security model** — backend-authoritative and fail-closed: broker and MT5 credentials never reach the browser, MT5 credentials are held in Windows Credential Manager behind a custom adapter, and startup probes refuse to run when anything is out of place.
- **Watchlists & workspaces** — multi-layout watchlists with layout sync, manual ordering and sort preferences.
- **Localization** — Simplified Chinese is the baseline UI language; five locales (en / ja / vi / zh / zh-TW) are kept complete by an 810-key CI gate.

## Architecture

A monorepo with independently testable frontend, backend and tooling boundaries:

| Path | What it is |
|---|---|
| `frontend/` | Next.js application — charting engine, drawing tools, workspaces, browser test suites |
| `backend/` | Go API — market data, Pine runtime, alerts, execution, MT5 bridges, PostgreSQL migrations |
| `tools/` | Managed MT5 worker install/readiness helpers and repository verification tooling |
| `docs/` | Architecture, security, operations and feature documentation |

The frontend owns presentation and browser interaction; durable state, secrets and execution authority live in the backend. Concurrency is treated as a correctness issue: race fixes land as named, tested changes (watchlist sync, Replay pause, canvas resize, Pine runtime scope, history-merge scheduling), never as one-off patches.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16.3.1, React 19, TypeScript 6.0.2, Lightweight Charts 5.2.0, Jotai, Tailwind CSS 4 |
| Backend | Go 1.26.5, PostgreSQL (forward-only migrations) |
| Execution | MT5 bridges (market data, session, streaming) + managed worker chain |
| Testing | 468 frontend test files (unit, architecture, browser/Playwright), Go test suites, CI consistency gates (tool-import manifest, `"use client"` directive placement, i18n completeness) |

## Getting started

Configuration templates are provided as `.env.example` files (no real credentials are in this repository).

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Backend: see `backend/Makefile` and `docs/OPERATIONS.md`. Production build/run entry points for Windows are `build-production.ps1` and `run-backend-production.ps1` in the repository root.

## Documentation

Design decisions, runbooks and audits live in [`docs/`](docs/) — start with `docs/PROJECT_STRUCTURE.md` and `docs/CURRENT_STATE.md`. Frontend-specific contracts are under `frontend/docs/`.

## License

MIT — see [LICENSE](LICENSE). Market X builds on the MarketLens foundation by DEVfancybear, also MIT-licensed; see the LICENSE file for the copyright notice.
