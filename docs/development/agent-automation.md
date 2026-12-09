# Agent Automation and Development Launcher

**Status:** The development-only agent-control package is implemented under tools/agent-control. It runs as an external stdio MCP process. It is not a Tauri backend, sidecar, product dependency, app port, or installer component.

## Owner requirements

- The launcher is removable after development and must not become a product runtime dependency.
- Codex and ZCode need a bounded path to inspect and operate Market X for later agent evaluation.
- Repository commands and builds stay in WSL. The MCP server runs in WSL and bridges to the managed Edge app through a fixed PowerShell UIA helper.
- Owner-authored X code is authoritative for frontend behavior and appearance. Tests, docs, and the TradingView design-spec skill support it but do not override it.

## Runtime boundary

The TypeScript MCP server uses stdio outside the product. It owns no application port, is not a Tauri sidecar, and does not add Rust commands, WebDriver, or a WebView remote-debugging interface. The Windows adapter uses UI Automation assemblies and only the fixed helper under tools/agent-control/windows/. A logged-in interactive Windows session is required for live UIA operations.

## Install and run from WSL

Use Node.js 24 or newer. From the repository root:

    cd /opt/marketx-work/MarketX/tools/agent-control
    npm ci
    npm test
    npm run smoke:windows
    npm start

The Windows MCP client command is:

    wsl.exe --exec node /opt/marketx-work/MarketX/tools/agent-control/src/server.js

The fixed development launcher starts the Vite preview and managed Edge app through tools/agent-control/scripts/marketx-dev.sh. Callers cannot provide an executable, command, URL, or process arguments. Stop only targets the launcher-owned Edge profile and verified Vite process group.

## MCP tool surface

The server exposes exactly 10 tools: start_marketx_dev, stop_marketx_dev, get_marketx_window, get_accessibility_tree, capture_marketx_window, click_element, set_element_value, select_element_option, wait_for_element, and pointer_action. Read-only tree and capture operations are bounded and omit control values. Accessible clicks, values, and option selection require exact allowlisted IDs; there are no approved combo-box IDs today.

Pointer actions support move, left click, left double-click, right-click, left-button drag, and bounded wheel input. Coordinates are client-relative to the verified Market X window. The adapter revalidates the launcher-owned window and foreground state for each target point, checks current client bounds, and requires WindowFromPoint/GetAncestor to resolve to the authorized HWND. Drags repeat checks every eight pixels and release the button in a finally block. Out-of-bounds, covered, or wrong-window targets fail closed.

Window capture uses Win32 PrintWindow against the verified HWND, rejects hidden or minimized windows, returns an in-memory PNG, and does not copy unrelated screen pixels. Pointer input is generic within the app client area, so it can reach visible controls as well as the chart. A foreground switch cannot be made atomic with Windows global mouse input; checks are repeated immediately before input and throughout a drag.

The MCP surface has no arbitrary process launch, command strings, filesystem access, JavaScript, Tauri invoke commands, order entry, or trade execution.

## Verification and limits

The mock-backed Node suite passes 8/8 tests across three test files. It verifies the fixed tool allowlist, schemas, launcher boundary, exact IDs, pointer actions, client-area limits, and HWND/session checks. These mocks do not prove live UIA input.

For this milestone, Edge browser inspection verified the real-data Vite preview at `/?marketxPreview=binance-ethusdt`: 100 real Binance ETHUSDT 15-minute candles, OHLC, current price, and both axes. The preview keeps workspaceReady false and does not start a backend. No live click, drag, or right-click smoke was performed because the owner requested browser-only inspection.

The latest Windows smoke found no launcher-managed Edge session (`found=false`). Earlier read-only checks verified a managed window, client bounds, PrintWindow output, and one no-button pointer move. Do not describe a live click/drag/right-click as tested.

The repository guardrail tests pass 19/19. The scanner reports one inherited X source file above the new size cap: frontend/src/components/chart/ChartLayoutWorkspace.tsx has 807 lines against an 800-line limit. The frontend build passes with existing chunk-size and ineffective-dynamic-import warnings.

## Related boundaries

Tauri WebDriver and WebView2 DevTools are separate development/test seams and are not part of this MCP package. Exclude credentials, account secrets, and unredacted trading data from evaluation records.
