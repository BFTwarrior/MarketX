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

## Data and editing boundaries

Watchlist previous close uses the previous completed daily candle. A missing
reference leaves a gap. Earnings, dividends and news remain disabled. Custom
source editing and deletion are local in the preview. Testing, enabling and
activation require a backend session. Session loss invalidates pending results.
The indicator catalog requires a backend. Without an explicit base URL or
development proxy, guest bootstrap, backend JSON calls and backend WebSocket
connections fail locally. The MT5 provider does not retry an unconfigured stream.
A prepared remote replay cannot replace the current snapshot in this state.
Local bar replay and direct public exchange streams remain separate.
Set `NEXT_PUBLIC_API_BASE_URL` to an explicit upstream. Enable
`NEXT_PUBLIC_DEV_API_PROXY=true` only when an external development
reverse proxy already forwards `/api/v1/` to the intended backend and serves
the UI on the same origin. This flag selects the browser origin and takes
precedence over a base URL in development. Vite does not forward these
requests itself. Leave the flag unset for a standalone Vite preview. Use
an explicit backend address when directly targeting a separately hosted API.
The loopback integration check uses an isolated reverse proxy and catalog
upstream. It does not start a production backend or test WebSocket upgrades.
Public market requests use their own route. Never substitute invented
values or claim remote persistence from a local change.

## Production loading

The Vite startup groups capture only static imports. Chart settings, the object
tree, Pine, journal and analytics load when opened. Chart settings remain mounted
after the first opening so closing effects and local draft state still work. Push
SDKs load only after checking configuration. The production chunk test builds
in memory, follows static imports, checks for cycles and verifies optional panels
are present but deferred. It checks both individual asset sizes and total initial
JavaScript against the earlier 2,607,897-byte build. It does not time first paint.

## Saved layout preferences

On first import the toolbar copies the previous autosave, list sort and name
emoji preferences from the existing favorites namespace to their corresponding
`marketx.*` keys. Existing destination values win, including false or empty
settings. The original keys remain available for rollback. A browser storage
failure leaves the original untouched. If copying fails after a successful read,
the toolbar continues using the earlier preference for this session. Local
layout documents and favorite IDs keep their existing keys.

## Guardrail review

All verification commands and scenarios in this guide follow the owner's
[testing scope](../../AGENTS.md#running-the-checks). During a pause, review
existing evidence only and keep unverified work pending. An authorized push
can trigger CI independently of local testing.

When authorized, run `npm run test:guardrails` and `npm run guardrails` at the repository root.
The 400-line file and 80-line function targets are advisory. Length alone
requires no repair up to and including the applicable limits of 800 lines
for ordinary files and 120 lines for functions. Evaluate them separately. No
legacy entry may suppress a file target or hard failure. The 1,200-line limit
applies to qualifying tests only. A helper or production export cannot borrow
that limit from a directory name. Compare every remaining legacy entry by
path, content hash and finding. Remove obsolete records. Do not renew a hash
to accommodate changes. Unchanged historical long functions remain visible.
Check [the root policy](../../AGENTS.md#exception-review-before-commit-or-merge)
for the complete list of permitted exceptions and required evidence.

The tool inventory checks local scripts and verifies unchanged third-party
files against pinned blobs. The [upstream record](../../tools/agent-skills/UPSTREAM.md)
identifies the source revision. Recheck each vendor change individually.

## Test scope

When authorized, run these commands from frontend under Ubuntu with Node 24.15 and installed dependencies.

- Install the frontend lockfile with `npm ci` after dependency changes. `npm run build`
  runs `typecheck:app` and `typecheck:tests` with the pinned TypeScript 7 CLI before
  Vite. The application includes the Vite config and all client TypeScript modules except
  test files, the retired Terminal entry, app routes, instrumentation, proxy and server
  directory. Imported dependencies remain checked. The test project covers src
  Vitest cases, Node test files, their helpers and dependencies. The TypeScript 6
  API is reserved for tooling. The same test typecheck covers all 38 browser
  specifications, their support modules and the isolated MT5 API specification.
  The pinned development dependency supplies runner types. Typechecking
  does not start a browser, execute a scenario or access an account.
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


## Browser acceptance inventory

The table groups all 38 inherited spec filenames without `.spec.ts`. A row
can contain partial checks. A successful mouse action does not satisfy all
assertions in a file. Use the [status](../../STATUS.md) for observed behavior.

| Scope | Scenarios | Remaining evidence |
| --- | --- | --- |
| Chart navigation | chartAxisContextMenus, chartGridZoom, chartHoverFeedback, chartTimeNavigationBehavior, chartToolSwitchViewport, chartViewportSync | Repeated pan, scale cancellation, history prepend and viewport invariants |
| Layout | chartLayoutWorkspace, chartTaskTabs, rightSidebarWidth, terminalFramePolish | All presets, responsive sizing, layout restoration and pixel comparison |
| Menus | chartSettingsDialog, chartSettingsMigration, chartStyleBaseline, chartStyleMenu, comparisonMenuVisual, desktopOverlayRegression, intervalMenuParity | Save, migration, focus, disabled states and reference measurements |
| Drawings | drawingInteractions, drawingPriceLabelEvidence, drawingSnapshotMatrix, drawingToolbarPanel, midpointHandles, missingDrawingTools | Full tool matrix, geometry, labels, pointer ownership and persistence |
| Properties | objectSettingsPanels, objectSettingsStylePanel, trendLineSettingsTabs, trendLineSettingsWindow | Dialog variants, tab navigation and field transactions |
| Platform and language | additionalLocales, i18nCanvasReplayEvidence, localizationEvidence, platformUi, timeframeHotkey | Language changes, mobile layouts, keyboard and touch |
| Replay | replayFirstDay, replayMultiChartAvailability, replayToolbarParity | Dedicated replay data and service fixtures |
| Dependencies | marketLensReadiness, mt5HistoryPublication, tradeWorkspaceSmoke | Compatible readiness harness, history service and isolated trading adapter |

Broker dialog regressions use mocked command atoms. They exercise decimal
precision, review cancellation, live price changes, recycled tickets and account
switches without sending commands. These do not certify broker execution.

The separate operational API file `mt5VmPhase2Operational.spec.ts` is outside
the table. Keep it isolated from frontend verification and real accounts.
