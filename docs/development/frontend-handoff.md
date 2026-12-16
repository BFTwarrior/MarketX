# Frontend handoff

Updated 2026-12-16. Use the [read-only frontend](../../AGENTS.md#frontend-reference)
and [migration inventory](../behavior/frontend-migration-map.md). Preserve
confirmed measurements, icons, axes and blue accent. Check both implementations
before changing behavior to satisfy inherited tests. Review skipped files
under the [exception policy](../../AGENTS.md#exception-review-before-commit-or-merge).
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

See [status](../../STATUS.md) for the verification dates and outstanding checks.

## Entry points

Use Ubuntu WSL. Keep the owner-authored reference read-only and make changes in the current checkout.

The Vite shell mounts App, ViteProviders and ViteTerminal around DesktopTerminal. It does not bootstrap authentication or a backend. The explicit preview query requests real Binance ETHUSDT 15-minute candles. The matching series may render before workspace readiness. Do not substitute fabricated data when the network is unavailable.

Development and production builds use src/main.tsx by default.

## Test scope

Run these commands from frontend under Ubuntu with Node 24.15 and installed dependencies.

- `npm run build` invokes the pinned TypeScript 7 CLI directly before Vite. The test-only TypeScript 6 API can also install a binary named tsc.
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
