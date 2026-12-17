# Frontend handoff

Updated 2026-12-17. Use the [read-only frontend](../../AGENTS.md#frontend-reference)
and [migration inventory](../behavior/frontend-migration-map.md). Preserve
confirmed measurements, icons, axes and blue accent. Check both implementations
before changing behavior to satisfy inherited tests. Review skipped files
under the [exception policy](../../AGENTS.md#exception-review-before-commit-or-merge).

## Entry points

Use Ubuntu WSL. Keep the owner-authored reference read-only and make changes in the current checkout.

The Vite shell mounts App, ViteProviders and ViteTerminal around DesktopTerminal. It does not bootstrap authentication or a backend. The explicit preview query requests real Binance ETHUSDT 15-minute candles. The matching series may render before workspace readiness. Do not substitute fabricated data when the network is unavailable.

Development and production builds use `src/main.tsx` by default. The Vite development server
and `vite preview` both serve the read-only public exchange route. A static file server
alone does not provide this route. The adapters reject unknown paths and non-GET requests.
Each upstream request has a 12-second timeout. Both compacted and pass-through bodies
are bounded to 16 MiB. The runtime allows eight in-flight and 32 waiting requests.

- Binance, Bybit, OKX, Bitget and Gate public spot listings are merged by venue. Failed
  catalogs retry with backoff or on a network reconnect. A successful ticker cannot
  clear a failed candle stream. Gate timestamps are seconds. Earlier pages exclude
  the cursor. Gate 3m and 2H and Bitget 2H use lower-interval candles.
- Local alerts restore before the terminal mounts, subscribe to quotes and evaluate
  while open. Popup, sound and browser delivery depend on local preferences and
  browser permission. Remote channels require separate capabilities. Do not
  infer background delivery from a successful crossing in an open tab.
- The simulator consumes only the active instrument’s chart candles. Switching
  instruments without a new bar clears the mark. A different instrument cannot
  fill, mark or close these simulated positions. A replay snapshot disconnects
  the normal simulator price. No live execution is enabled by this runtime.
- The trading workspace and secondary dialogs load on demand. Their state is retained
  after first use. Chart settings still open from their original store actions.

## Test scope

Run these commands from frontend under Ubuntu with Node 24.15 and installed dependencies.

- Install the frontend lockfile with `npm ci` after dependency changes. `npm run build`
  runs `typecheck:app` and `typecheck:tests` with the pinned TypeScript 7 CLI before
  Vite. The application includes the Vite config and all client TypeScript modules except
  test files, the retired Next entry, app routes, instrumentation, proxy and server
  directory. Imported dependencies remain checked. The test project covers src
  Vitest cases, Node test files, their helpers and dependencies. The TypeScript 6
  API is reserved for tooling. Browser and operational specs require their original
  runner types and stay outside these two programs.
- `npm test` runs Vitest in src and the inherited Node test files under tests. Use `npm run test:chart` for the smaller chart subset. Do not add its count to the full suite.
- The inherited tests use tsx, a CommonJS package boundary for TypeScript fixtures and explicit .mjs modules. The test-only tsconfig maps Next request and response types to Web API fixtures. Firebase Admin calls fail closed. These checks do not verify a deployed Next service, Firebase signatures or live trading.
- Missing retired Go and Next sources are reported as explicit skips. Their assertions remain available with the original sources. Vite and frontend Pine boundary checks run here.
- Browser and operational API specs are separate from Node tests. They require their own environment and authorization.

### Retired and operational coverage

The [Node skip inventory](../../tools/guardrails/retiredTests.json) names three
retired Go Pine checks, six proxy checks and two Next development server
checks. Missing dependencies remain visible as skips. Restoring the relevant
source allows the original tests to run. New, duplicate, differently justified
or pending Node cases fail verification. Review the inventory when retiring
a dependency. Do not broaden it to silence a test failure.

The 38 inherited browser specs use Playwright. Their interaction scenarios
require verification through the authorized BrowserYDJ interface in this
environment. Do not run the legacy MT5 operational spec against a live
terminal. It requires a dedicated test account, worker and explicit scope.

See [status](../../STATUS.md) for current counts and outstanding verification.
