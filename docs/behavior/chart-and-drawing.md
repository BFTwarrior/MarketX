# Chart and Drawing Behavior

## Reference and target boundary

Use X to establish inherited chart behavior and visual design. Explicit owner
decisions, verified MarketX changes and the current architecture take precedence. Tests and documentation are supporting evidence
and may be wrong or stale. If a test conflicts with current code, follow the code
and correct the test after confirming the discrepancy; do not change code merely
to satisfy an unverified test. This is a targeted refactor to unify inconsistent
styling, preserving owner-compared icons and their pixel placement, verified
behavior, and existing visual design. The repository-local TradingView design-spec
skill/reference is a measurement guide only. The [reference frontend](frontend-migration-map.md) is the owner's old
checkout at `a18f9762` as of 2026-12-16. X denotes that frontend in the
current guidance. Paths starting with `frontend/` refer to the old repository
root when citing inherited evidence. Verify their current equivalents.

The target shell presents chart state and input. Follow [AGENTS.md](../../AGENTS.md) and the [founding charter](../founding-charter.md) for the Rust/kernel boundary and Tauri `invoke` interface. Do not carry over legacy Go/HTTP routes or the old browser-storage key as target interfaces. Market-data transport belongs to the shared [market-data contract](market-data.md); chart components consume its current series projection.

## MarketX verification boundary

The object tree routes drawing changes to the owning pane. Undo and redo keep
the originating layout, pane and symbol even when a viewport change is waiting
for the 140 ms settling timer. A pane switch must clear stale crosshair details
for the same symbol and timeframe. Test both immediate and delayed undo.

The renderer exposes redraw, immediate render and cleanup callbacks. React
can store them in refs and call them without the original receiver. Keep the
detached callback regression alongside cache and geometry tests. In Edge,
also check the initial chart after a clean development load.

## Chart interaction contract

- A symbol or timeframe selection changes the active chart identity and loads that series. When the first authoritative non-empty series for a changed identity is ready, the chart returns to its latest-data region and normal price autoscale. The old browser acceptance test also checks that timeframe changes reconcile indicator panes in one viewport transaction.
- Users can zoom the time axis, pan the plot, scale the price/time axes, reset an axis, and resize the chart. Crosshair and overlays must follow the same live chart projection through pan, zoom, scale, resize, and data replacement. Store drawing coordinates as time/price values, not screen pixels.
- Prepending older history preserves the visible timestamps and zoom span. A deliberate Go To jump takes precedence over a deferred history-restore operation. A symbol change after a manual pan returns to the latest price region. Selecting a drawing tool must not shift the viewport or rescale price.
- The range toolbar is anchored to loaded candle time rather than wall-clock time. The legacy Go To contract selects the first loaded candle at or after the requested instant, loads an around-window when needed, then applies the jump after that candle is rendered. `All` fits the loaded content. These are behavior candidates; legacy HTTP transport is not a target requirement.
- The archived timeframe persistence test expects a selected interval to survive reload and falls back to `15m` for absent or invalid legacy values. Treat this as supporting evidence and check current X code before adopting it. If a test conflicts with current code, follow the code and correct the test only after confirming the discrepancy; do not change code to satisfy an unverified test. Adapt confirmed behavior through the target settings boundary without retaining the legacy localStorage key.

Primary implementation evidence: `frontend/src/services/api/resources/timeNavigationApi.ts` and `frontend/src/components/chart/ChartTimeToolbar.tsx`. Supporting documentation and tests: `frontend/docs/ZOOM_VIEWPORT_SYNC_ARCHITECTURE.md`, `frontend/docs/CHART_TIME_NAVIGATION_ARCHITECTURE.md`, `frontend/tests/browser/chartViewportSync.spec.ts`, `frontend/tests/browser/chartToolSwitchViewport.spec.ts`, `frontend/tests/browser/chartGridZoom.spec.ts`, `frontend/tests/browser/chartTimeNavigationBehavior.spec.ts`, `frontend/tests/chart/chartTimeNavigation.test.ts`, and `frontend/tests/chart/chartTimeframePersistence.test.ts`.

### Range-shortcut behavior and evidence conflict

Current X code resolves range shortcuts with timeframe null and applies only the
visible time range. frontend/src/services/api/resources/timeNavigationApi.ts
defines that null-timeframe contract and the local resolver returns null;
frontend/src/components/chart/ChartTimeToolbar.tsx applies the viewport without
switching the series. The unit test
frontend/tests/chart/timeNavigationShortcutTimeframe.test.ts corroborates this.

An archived architecture note described a switch to daily bars for 1Y.
The scenario uses the loopback Vite development server specified by
`MARKETX_CHART_TEST_ORIGIN` and needs Binance connectivity. It checks the interval before and
after choosing 1Y. The live Edge check retained 15m on ETHUSDT. This
checks interval selection only. It does not establish one year of history.

## Drawing control points and properties

- A drawing is anchored in chart time/price space. Creation and transform previews are transient; commit one completed create, move, or resize to drawing state/history at the gesture boundary. Two-point tools support click-click and press-drag-release creation. Keep Drawing may leave the tool selected, but another drawing requires a fresh pointer press.
- Selected drawings expose the handles defined by their geometry. Painting, hit testing, bounds, and visible handles must agree; a handle keeps its own stable anchor identity and changes only that anchor. Body drags move the object. When handles overlap and the hit is ambiguous, treat the gesture as a body move rather than choosing an arbitrary point. Trendline endpoint resize and its optional midpoint/body behavior are explicitly covered.
- Opening Settings on a selected drawing exposes the properties dialog, initially on Style. A double-click can open the same drawing-specific settings without changing the chart viewport, drawing geometry, or history. The Coordinates tab edits a point's time/price; confirming is one undoable change, and undo/redo restores the prior/updated coordinates. Escape closes the dialog and returns focus to its opener.
- Handle topology is tool-specific: the archived tests verify derived rectangle and special-geometry handles, unique hit identities, and semantic resize behavior. Keep those as per-tool acceptance cases rather than assuming every tool has two editable points.

Evidence: `frontend/docs/DRAWING_ENGINE_ARCHITECTURE.md`, `frontend/docs/TOOL_REGISTRY.md`, `frontend/tests/browser/drawingInteractions.spec.ts`, `frontend/tests/drawing/midpointHandles.test.ts`, `frontend/tests/drawing/specialHandleProfiles.test.ts`, `frontend/tests/drawing/boxSelectionHandles.test.ts`, `frontend/tests/drawing/drawingCoordinates.test.ts`, and `frontend/tests/drawing/drawingSettingsSchema.test.ts`.

## Owner-authored visual state rules

Use the current X implementation code as the owner-authored baseline. The owner
documents and tests below are supporting evidence only; they may be wrong or stale
and must be checked against current code. Preserve the existing implementation's
visuals when they agree with the owner-compared baseline. The selected records are
preserved in [owner-authored references](owner-authored-reference/).

- **Current-price marker:** October 12 owner evidence records removing the symbol color chip and triangle while retaining the price, countdown, current-price line, and accessibility semantics. The older [chart visual profile](owner-authored-reference/chart-visual-profile.md#6-current-price-marker) still describes the chip. Treat both records and the cited test as supporting evidence; preserve the current X implementation and resolve any mismatch against its code. Do not hardcode a width based only on the two reported measurements (76px and 82px at 1366px/1100px). Evidence: X `docs/EVIDENCE-current-price-label-match-tradingview-20261012.md:5-15`, `docs/EVIDENCE-chart-text-clarity-20261012.md:23`, and `frontend/tests/browser/desktopOverlayRegression.spec.ts:226-248`.
- **Text and grid:** the October text record and profile tests report coordinate colors,
  theme-specific chart text sizes, and grid behavior. These are supporting claims,
  not implementation authority; check current X code before fixing values. Do not
  label a property unresolved solely because tests or documentation disagree. If a
  mismatch with current code is confirmed, follow the code and correct the stale
  test or document. Supporting evidence: `docs/EVIDENCE-chart-text-clarity-20261012.md:5-8`,
  `frontend/tests/chart/chartVisualProfile.test.ts:40-46,118-139`,
  `frontend/tests/browser/desktopOverlayRegression.spec.ts:236-245`, and
  [chart visual profile](owner-authored-reference/chart-visual-profile.md#5-main-chart-rules).
- **Visible disabled versus fully hidden:** unsupported timeframe rows remain visible but disabled (`frontend/docs/CHART_TIME_NAVIGATION_ARCHITECTURE.md:209-211`). Unchecked Fibonacci level rows remain visible and can be enabled or edited (`frontend/docs/FIBONACCI_TOOLS_MAINTENANCE.md:71-76`). By contrast, the legacy `fib` drawing id stays supported for existing objects but is omitted from creation menus; it is contract-only in the snapshot matrix (`frontend/docs/FIBONACCI_TOOLS_MAINTENANCE.md:18-19`; [snapshot matrix](owner-authored-reference/drawing-tools-visual-snapshot-matrix.md#correctness-boundary), especially lines 72-75). These sources specify availability semantics, not a shared disabled gray token.
- **Hover-only UI:** indicator legend controls stay hidden until hover/focus, and a pane legend stays hidden until the pane has non-zero measured height (`frontend/docs/CHART_VISUAL_PROFILE.md:193-216`). Preserve this visibility behavior while keeping the chart geometry measurement stable.
- **Drawing visibility and lock:** Hide selected/all changes `visible` state and undo restores it (`frontend/tests/browser/drawingInteractions.spec.ts:647-663`). The owner selection note says locked drawings are dimmed (`frontend/docs/SELECTION_ENGINE.md:50-55`), while the browser test checks lock state and undo only (`frontend/tests/browser/drawingInteractions.spec.ts:642-645`). These are supporting claims; current X drawing code decides the actual visual state. Preserve that implementation and correct tests only after confirming a conflict with code.
- **Toolbar:** cursor click activates immediately; grouped tools allow one flyout at a time; choosing a tool closes it and updates the active icon; outside/right-click/Escape closes the flyout. Last-used icon is session-only, and the color grid appears on group hover (`frontend/docs/TOOLBAR_BEHAVIOR.md:5-44`; [copied toolbar reference](owner-authored-reference/drawing-toolbar-behavior.md)). The source note is dated 2026-06-26, so do not carry over its old per-group item counts without checking the current manifest.

## Historical comparison of 3b484e9 and a18f976

The two snapshots contain identical copies of the selected profile, matrix, toolbar, and current-price evidence; the chart-text evidence differs only by line endings. The current-price supersession and the countdown/width inconsistencies above must remain explicit during implementation.

The cited chart/layout, viewport, time-navigation, drawing-engine, and tool-registry documents are present in both snapshots. The selected chart viewport, drawing interaction, handle, settings, and shortcut tests were also present in both with matching behavior; the timeframe-persistence test differed only in line endings. No a18f976-only behavior was identified in this evidence set. The shortcut-rule conflict above is already present in both snapshots.
