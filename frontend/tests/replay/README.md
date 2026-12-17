# Replay Contract Tests

These tests cover client responsibilities. Server clocks, aggregation and
execution require a separate environment. MarketX has no Go runtime.

From `frontend` under Ubuntu WSL with Node 24.15 and installed dependencies, run

```bash
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test "tests/replay/**/*.test.{ts,mjs}"
```

Use `npm test` for Vitest and the full inherited Node suite. See the
[frontend handoff](../../../docs/development/frontend-handoff.md) for browser
scope and [current results](../../../STATUS.md) for acceptance evidence.

The suite covers feature-gate semantics, server snapshot replacement, ordered
event application, duplicate/gap handling, progressive bar projection,
isolated trading projection, synchronized and sparse layout DTOs, exact
per-track availability recovery, typed API error messages, shared
chart-interaction ownership, chart lifecycle guards, and deterministic one-bar
viewport behavior.

Browser regressions live in `tests/browser/`:

- `replayFirstDay.spec.ts` exercises `Select bar -> Select date -> First day`
  and asserts that the first revealed candle keeps the normal logical width.
- `replayMultiChartAvailability.spec.ts` reproduces the four-pane `422`
  availability response, verifies that only the unavailable sibling is
  isolated, and asserts that the remaining backend tracks keep their original
  pane slots.
- `chartLayoutWorkspace.spec.ts` covers all layout presets, symbol drop targets,
  per-pane countdowns, and pane-owned drawings and indicators.
