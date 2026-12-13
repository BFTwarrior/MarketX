# Project status

Updated 2026-12-13. The current milestone covers the owner-authored X frontend, the Edge preview and frontend tests. Native Tauri integration, Rust services, execution and persistence remain outside this work.

## Frontend work plan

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

## Verification

| Check | Result |
| --- | --- |
| Frontend build | TypeScript 7.0.2 and Vite passed. |
| Frontend default tests | 142 Vitest tests passed across 26 files. The inherited Node suite registered 1,732 cases across 328 files, with 1,721 passing and 11 skipped. |
| Time-axis alignment | Two six-frame ETHUSDT 15m checks matched 103/103 and 102/102 complete labels to a vertical grid line within 1px. Switching between UTC+8 and UTC preserved the panned and zoomed range. |
| Chart subset | 35 passed. These are part of the inherited suite. |
| Guardrails | 19 tests passed. The scan reported 0 errors, 14 file-length warnings and 1.64% line duplication. |

## Panel verification and limits

- The Edge reference showed a 300px content area and a 34px tab strip. The alarm text measured 260 × 48px and its button 88 × 34px. The log used a 120 × 120px palm illustration, a 16px gap and 16px text on 24px lines. The local icon uses TreePalm. The final reference capture timed out, so the silhouette is unverified.
- The watchlist settings menu measured 222 × 603px. The title and symbol were readable in the checked view. Unsupported features use the chart context menu gray. Verify all themes, sizes and locales before claiming pixel parity.
- Copy and move require eligible local, chart-only drawings and a visible initialized destination with the same symbol. Grouped and execution-bound drawings are excluded. Tests cover conflicts and write failures.

## Limits

- The retired Go Pine source tree accounts for 3 skips. The absent Next development proxy and server account for 8. None count as passes. See [test scope](docs/development/frontend-handoff.md).
- The 38 Playwright browser specs and one operational MT5 API spec are separate and were not run. No live account or backend was provisioned.
- The large frontend chunk and the mixed static and dynamic HistoricalDataService import still produce build warnings.
