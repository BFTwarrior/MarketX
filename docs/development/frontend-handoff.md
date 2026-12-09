# Frontend Code Handoff

**Date:** 2026-12-09
**Scope:** X frontend migration and browser-only Vite preview. No backend implementation.

## Source and decision rules

The owner-authored X project is the source of truth for frontend behavior. Preserve the compared icons, dimensions, pixel positions, chart appearance, responsive axis behavior, and verified interactions. Unify only inconsistent styling. Current X implementation code outranks tests and documentation; inspect source before correcting an assertion.

Write source comments, docstrings, project documents, and error-log entries in English. Keep localized interface text in its intended product language. Record implementation, runtime, build, test, guardrail, and tooling failures in the append-only [error log](error-log.md). See [AGENTS.md](../../AGENTS.md) for the complete project rules.

## Frontend entry path

The Vite entry is frontend/src/main.tsx.

1. main.tsx imports X's global stylesheet and mounts React.
2. App.tsx composes the Vite-only providers and terminal wrapper.
3. ViteProviders.tsx supplies Jotai, React Query, and document theme synchronization.
4. ViteTerminal.tsx mounts DesktopTerminal, dialogs, hotkeys, localization, and local store hydration.
5. DesktopTerminal mounts the X chart, top toolbar, drawing rail, watchlist/sidebar, and workspace panels.

The Vite shell omits Next GlobalRuntime, guest authentication, backend workspace initialization, and automatic market-data startup. The ordinary route does not generate candles or quotes; X's valid session cache may restore previously retained real candles. Mounted controls may still call legacy API paths; no backend or Vite API proxy handles those requests.

## Explicit Binance preview

Open http://127.0.0.1:1420/?marketxPreview=binance-ethusdt to enable the preview. The flag works only in Vite development. It requests up to 100 real Binance Spot BINANCE:ETHUSDT 15-minute candles directly from Binance's public data-api.binance.vision endpoint through HistoricalDataService, then stores the returned bars in the client market-data store. It does not generate sample candles or quotes, start a local API or backend, bootstrap guest authentication, or mount GlobalRuntime.

The preview keeps workspaceReady false. ChartLayoutWorkspace has a display-only gate for the matching symbol, timeframe, and nonempty preview series; its backend workspace subscriptions and history bootstrap remain off. Without the exact query flag, the preview fetch does not run.

Browser-only Edge inspection after the mounted-pane gate fix showed the 100 real candles and visible price and time axes. X's existing responsive axis behavior remains in place.

## Run the preview in WSL

From the repository checkout:

    cd /opt/marketx-work/MarketX/frontend
    npm ci
    npm run dev

Open the preview URL above in Edge. The Vite adapter replaces process.env with NEXT_PUBLIC_ values and NODE_ENV while keeping Node's process object out of the browser bundle. With no explicit API base, legacy API requests stay on the Vite origin, where no API proxy is configured; they do not start or reach a backend.

The frontend build command is npm run build. The last recorded build transformed 2,340 modules and reported an oversized JavaScript chunk plus an ineffective dynamic-import warning for HistoricalDataService.

## Development MCP and pointer seam

tools/agent-control is a removable external stdio MCP package. It is not a Tauri sidecar, product runtime dependency, installer component, or application network service. Its fixed launcher starts Vite and a separate Edge app-mode window with a per-run isolated profile.

Approved accessible clicks are limited to symbol search, the profile menu, and the theme toggle. Symbol search is the only approved value target. Pointer actions are move, left click, left double-click, right click, left-button drag, and wheel bounded to 1,200 units. Coordinates are relative to the authorized Market X client area, not just the chart plot. The adapter validates the isolated Edge session, foreground window, client bounds, and Win32 hit-test root; covered or out-of-bounds points fail closed. Window capture uses PrintWindow for the authorized HWND and returns an in-memory PNG.

The package has no arbitrary process or command launch, filesystem or JavaScript access, full-screen capture, Tauri invoke, or explicit trade/order tool. Pointer input is generic within the client area and can interact with visible controls. The current schema and tool boundary are documented in [tools/agent-control/README.md](../../tools/agent-control/README.md).

## Verification and limits

The agent-control mock suite passes 8/8 tests. Browser-only inspection verified the preview and axes. No live click, drag, or right-click smoke was performed because the requested inspection was browser-only; mock results do not prove live UIA input.

The Vite config discovers frontend/src/**/*.test.{ts,tsx}; it does not discover the imported X tests under frontend/tests/. A clean Vite build and Edge rendering do not establish native Tauri behavior, backend behavior, or Tauri command contracts.

## Open guardrail item

The guardrails scanner still reports the inherited X file frontend/src/components/chart/ChartLayoutWorkspace.tsx at 807 lines, above the 800-line hard limit. This remains an open guardrail finding; do not suppress or silently grandfather the finding.

## Next work after this handoff

1. Resolve the inherited 807-line guardrail finding with an owner-approved focused extraction.
2. Keep the browser preview, MCP boundary, and live-input verification limits accurate in documentation.
3. Continue native Rust/Tauri and backend integration only in a later authorized milestone.
