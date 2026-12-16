# Project status

Updated 2026-12-16. The current milestone covers the owner-authored X frontend, the Edge preview and frontend tests. Native Tauri integration, Rust services, execution and persistence remain outside this work.

## December 16 watchlist and guardrail repair

On top of `4ceb5db`, the isolated watchlist refactor removes the 837-line
store registration and preserves the public exports. Seven historical hard
limits remain registered. The scanner reports 11 file targets, 186 unchanged
functions above 120 lines and 128 review-range functions. The production
build passed, as did 164 Vitest and 1,727 Node cases. Eleven retired cases
were skipped. These totals exclude simultaneous uncommitted feature edits.

The private preview boundary applies only to Git-ignored, untracked files in
`frontend/src/local-preview/`. Tracked files and other untracked source files
remain subject to checks. Missing archive evidence is reported per path so
graph mismatches remain visible in the same run.

## Changes since the December 13 verification

Through `eb4908b`, the local branch includes chart context menus and symbol
settings (`59e77f0`), object-tree visibility and drag interactions (`a522172`),
reorder animation (`9fca2b7`) and display settings with disabled controls
(`eb4908b`). The [error log](docs/development/error-log.md) records scoped
checks for ratio locking, time zones and unsupported controls. Full regression
and visual parity for these changes remain unconfirmed here.

The [migration inventory](docs/behavior/frontend-migration-map.md) tracks
11 historical path differences. Two market-data test paths now have new coverage. The December 16 size audit found eight matching
legacy hard-limit exceptions. The P0 changes split the 1,133-line global
stylesheet into global theme and base rules (611), terminal controls (133)
and responsive dialogs (387). Both entry points load them in original order.
Keep the theme and shared base cascade together while reviewing future changes.

The original isolated P0 scan covers 1,238 product and test sources. It flags 193
unchanged functions over 120 lines and 27 stale legacy entries for follow-up.
The duplicate line ratio with test and locale directories included was 2.49%.
See [guardrail instructions](AGENTS.md#running-the-checks) for local archive
comparison and graph validation. These results exclude parallel working edits.

## December 16 market-data acceptance

Five offline reference checks exposed four gaps in Bitget history, turnover,
instrument metadata and ranking cache reuse. All five pass after the fix.
Five project cases in two additional Node files cover these behaviors and
the exact 90-day boundary. Public exchange transport now lives separately
and its previous file-length suppression was removed. No live venue,
trading or MT5 acceptance is implied.

## December 16 frontend refactoring

The isolated tree splits drawing geometry, persistence and tests, chart and
replay state, localized copy and history providers. The scan now reports 12
files over the 400-line target, down from 23. It still flags 190 unchanged
functions over 120 lines and 133 in the review range. Two more obsolete
registrations were removed. No threshold was raised. The production build
and both test suites passed with the same totals as the audit below.

## December 16 regression and exception audit

Removed the 27 inactive legacy registrations without adding or renewing any.
The checks reject future mismatches. CI now runs the frontend build, Vitest
and the inherited Node suite after guardrails. Local verification on the
isolated tree found 157 passing Vitest tests in 27 files and 1,733 Node tests
in 328 files (1,722 passes and 11 skips). The Node reporter checks each skip
against its original file, name and retired dependency. A new skip failed the
negative control. A hosted Actions run has not been observed.

BrowserYDJ in Edge displayed the empty production shell and the development
ETHUSDT 15-minute series, price and time scales, watchlist and alert empty
state. Interaction checks stopped after repeated transport errors in separate
Edge sessions. No claim of pixel parity, full browser coverage or live API
verification follows from these checks.

## Frontend work plan (December 13 snapshot)

| Order | Area | Acceptance checks | State |
| --- | --- | --- | --- |
| 1 | [Translation guide](docs/development/translation-guide.md) and six locales | en, zh, zh-TW, ja, vi and ko. Check message coverage, preferences, document language and chart labels. | Registry and automated checks passed. Native-language review pending. |
| 2 | Watchlist and details | Match measured header, columns, grouping, actions, symbol changes and data-backed details. | Tested. Header and menus checked in Edge. |
| 3 | Alerts and log | Check tabs, toolbar, sorting, filtering, row actions, empty states and CSV. | Tested. Clock verified. Log illustration needs visual comparison. |
| 4 | Object tree and data window | Check selection, drawing actions, visibility, time zone and crosshair values. | Component and transfer tests passed. Visual comparison pending. |
| 5 | Price and time axes | Match the supplied tick hierarchy, spacing, labels and aligned grid in both price-axis positions. | Right axis and time scale checked in Edge. Left axis tested in code. |
| 6 | Project instructions | Attach available references, specify control behavior and enforce gray-only disabled actions. | Recorded |

## Development boundary

Run builds, tests and Git in Ubuntu WSL from the repository root. Follow the [preview instructions](README.md) for a fresh checkout.

## Verification recorded December 13, 2026

| Check | Result |
| --- | --- |
| Frontend build | TypeScript 7.0.2 and Vite passed. |
| Frontend default tests | 142 Vitest tests passed across 26 files. The inherited Node suite registered 1,732 cases across 328 files, with 1,721 passing and 11 skipped. |
| Time-axis alignment | Two six-frame ETHUSDT 15m checks matched 103/103 and 102/102 complete labels to a vertical grid line within 1px. Switching between UTC+8 and UTC preserved the panned and zoomed range. |
| Chart subset | 35 passed. These are part of the inherited suite. |
| Guardrails | 19 tests passed. The scan reported 0 errors, 14 file-length warnings and 1.64% line duplication. |

## December 13 panel verification and limits

- The Edge reference showed a 300px content area and a 34px tab strip. The alarm text measured 260 × 48px and its button 88 × 34px. The log used a 120 × 120px palm illustration, a 16px gap and 16px text on 24px lines. The local icon uses TreePalm. The final reference capture timed out, so the silhouette is unverified.
- The watchlist settings menu measured 222 × 603px. The title and symbol were readable in the checked view. Unsupported features use the chart context menu gray. Verify all themes, sizes and locales before claiming pixel parity.
- Copy and move require eligible local, chart-only drawings and a visible initialized destination with the same symbol. Grouped and execution-bound drawings are excluded. Tests cover conflicts and write failures.

## December 13 test and build limits

- The retired Go Pine source tree accounts for 3 skips. The absent Next development proxy and server account for 8. None count as passes. See [test scope](docs/development/frontend-handoff.md).
- The 38 Playwright browser specs and one operational MT5 API spec are separate and were not run. No live account or backend was provisioned.
- The large frontend chunk and the mixed static and dynamic HistoricalDataService import still produce build warnings.
