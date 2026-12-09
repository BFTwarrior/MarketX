# Market X

Market X is a desktop trading terminal. The current milestone ports the owner-authored X frontend into a removable Vite preview. Backend and native Tauri integration are out of scope.

## Current milestone

- The X frontend, tests, and public assets live under frontend/. Preserve owner-verified icons, pixel positions, chart geometry, responsive price/time axis behavior, and disabled or hidden states. Resolve inconsistent styling without overriding X code with tests or docs.
- The normal Vite route mounts the real terminal and does not synthesize candles or quotes. The explicit development preview route `/?marketxPreview=binance-ethusdt` loads 100 real Binance ETHUSDT 15-minute candles. It leaves workspaceReady false and starts no backend or authentication bootstrap.
- Edge verification shows candles and both axes. Price-axis label spacing follows the visible price range and chart-pane height. The native time grid follows chart width and visible bars; time labels use the inherited Lightweight Charts spacing behavior.
- The removable external stdio MCP package is under tools/agent-control/. It has 10 allowlisted tools and bounded client-area pointer actions. Its mock suite passes 8/8; no live click, drag, or right-click smoke was performed.
- No market-data backend, Rust commands, or native Tauri behavior is implemented or verified in this milestone.

## Work in WSL

Frontend preview:

    cd /opt/marketx-work/MarketX/frontend
    npm ci
    npm run dev

Open `http://127.0.0.1:1420/` in Edge. To load the explicit real-data preview, append `?marketxPreview=binance-ethusdt`. Development launcher and MCP details are in [Agent automation](docs/development/agent-automation.md).

Build and repository guardrails:

    cd /opt/marketx-work/MarketX/frontend
    npm run build
    cd /opt/marketx-work/MarketX
    npm run guardrails
    npm run test:guardrails

The latest frontend build passed. `npm run guardrails` reports one inherited source-size finding: X's ChartLayoutWorkspace.tsx is 807 lines against the new 800-line cap. Guardrail tests pass 19/19. The frontend Vitest command only discovers frontend/src/**/*.test.{ts,tsx}; it does not discover imported tests under frontend/tests/. Report exact test scope and counts.

## Handoff documents

- [Frontend code handoff](docs/development/frontend-handoff.md)
- [Frontend migration map](docs/behavior/frontend-migration-map.md)
- [Agent automation and launcher](docs/development/agent-automation.md)
- [Append-only error log](docs/development/error-log.md)
- [Founding charter](docs/founding-charter.md)

## Source precedence

Current owner-authored X code is the primary source for behavior and visuals. Owner notes, tests, and the repository-local TradingView design-spec skill are supporting references; they do not override X code or owner-confirmed details. Keep the current blue accent. Violet is not the primary brand color.
