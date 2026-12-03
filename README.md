# Market X — a MarketLens-derived build

This repository holds the source snapshot of the version of [MarketLens](https://github.com/DEVfancybear/MarketLens) that I (BFTwarrior) have been building on, shared for collaboration with the upstream author. Discussion thread: [DEVfancybear/MarketLens issue #1](https://github.com/DEVfancybear/MarketLens/issues/1).

## Contents

| File | What it is |
|---|---|
| `MarketLens-workspace-2026-12-03.zip` | Full working-tree snapshot of my build (2,075 files: Next.js frontend, Go backend, docs, tools) |
| `SHA256SUMS.txt` | SHA256 checksum of the snapshot zip |
| `PR-LIST.md` | The pieces I can split into small, independently landable PRs for upstream, with ground rules and honest flags |

## Snapshot facts

- Snapshot date: 2026-12-03 (Asia/Shanghai)
- My branch: `feat/race-fixes-ci-coverage`
- Baseline: `d1a17216`; 262 tracked modifications + 137 untracked files relative to it
- It is a working-tree snapshot, not a clean release. No `.git`, no real `.env` files, keys, certificates, database dumps or logs are included (only `.env.example`-style templates).

## How my build differs from upstream (summary)

1. **Managed MT5 worker** — I kept developing the path currently paused upstream: bare-metal/VM worker installation, image automation, a Windows Credential Manager adapter with fail-closed startup probes, and production readiness gates, including the `tools/` helpers.
2. **Drawing interaction architecture** — chart interaction and drawing interaction stay independent, control-point rendering is its own layer, and my rule is no conditional patches for drawing bugs.
3. **Pine runtime** — a compiler-oriented route (compiler split into feature modules + a built-in indicator manifest) instead of upstream's runtime-oriented structure.
4. **Race fixes and test coverage** — a long series of race fixes (watchlist sync, replay pause, canvas resize, Pine runtime scope) plus expanded test suites and three extra CI checks (tool imports, directive placement, unit tests).
5. **TradingView parity by measurement** — the real TradingView UI measured via CDP (pixel dimensions, design tokens, glyph paths), with intentional deviations documented rather than hidden.
6. **Localization** — Simplified Chinese is the baseline UI language, with a five-language key-completeness gate in CI.

## Two honest flags

- My branch renames the Go module to `github.com/marketx/backend` and the product to Market X.
- My migration `0043` has different content than upstream's `0043`, so a direct merge needs coordination on the migration chain first.

See `PR-LIST.md` for what I can offer as focused PRs. License: same as upstream MarketLens (see `LICENSE` inside the snapshot).
