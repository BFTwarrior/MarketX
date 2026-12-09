# Project Status

**Updated:** 2026-12-09
**Current milestone:** X frontend migration, removable development launcher, pointer seam, and development-only MCP. Backend implementation is out of scope.

## Progress

Estimated completion: **88%** for this milestone; frontend presentation and browser preview: **92%**.

## Completed

- Imported the owner-authored X frontend, tests, and public assets.
- Preserved the X price-axis and time-axis density behavior, dimensions, icons, colors, and verified hidden/disabled states.
- Added a Vite-only Edge preview. The ordinary route starts without fake market data. The explicit query `?marketxPreview=binance-ethusdt` loads real Binance ETHUSDT 15-minute data and leaves backend/auth bootstrap off.
- Fixed the mounted chart-pane gate that discarded preview candles while workspaceReady was false. Edge now shows 100 candles, OHLC, the current-price marker, and both axes.
- Added a removable external stdio MCP package with 10 fixed tools, allowlisted controls, client-relative pointer input, right-click support, in-window checks, and HWND-only capture.
- Updated AGENTS.md, README, the frontend migration map, launcher docs, code handoff, charter, and append-only English error log.

## Remaining

- Refactor the inherited X ChartLayoutWorkspace.tsx (807 lines) to satisfy the new 800-line source cap; the guardrail scanner reports this single error. Do not suppress the rule or change X behavior.
- Live click, drag, and right-click smoke remains unverified. Current inspection was requested through the Edge browser only; package mock tests are not proof of live pointer input.
- Native Tauri/backend integration remains a later milestone.

## Verification

- `frontend/npm run build` passed: 2,340 modules transformed. Existing warnings remain for a 2.75 MB JavaScript chunk and an ineffective dynamic import of HistoricalDataService.
- Edge verified 100 real Binance ETHUSDT 15-minute candles with visible price and time axes.
- `tools/agent-control/npm test`: 8/8 mock tests passed. `npm run test:guardrails`: 19/19 passed.
- `npm run guardrails` reports only the inherited 807-line ChartLayoutWorkspace source-size finding.
- Frontend Vitest config only discovers `frontend/src/**/*.test.{ts,tsx}`. It does not include the imported tests in `frontend/tests/`.

## Out of scope

Rust backend, market-data backend, persistence/auth bootstrap, order execution, and native Tauri verification. Never fabricate candles or quotes.
