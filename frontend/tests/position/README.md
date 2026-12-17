# Position Tests

This folder contains TypeScript tests for the Long / Short Position drawing tool.
See the [drawing contract](../../../docs/behavior/chart-and-drawing.md).

The current suite focuses on shared tick/price math because the settings dialog,
canvas labels, and future position-template code must all agree on the same
TradingView-style contract:

- `Ticks` is the integer distance between entry and target/stop in symbol ticks.
- `Price` is derived from `entry +/- ticks * tickSize`.
- Editing a price should snap to the symbol tick size and round-trip back to the
  same tick count.
- Long and Short use the same math, with opposite profit/stop directions.
- Lot sizing is derived from Long/Short `SL-entry` distance, account risk,
  symbol tick value, and broker lot step/min/max.
- Drawing projection quantity follows TradingView's `min(QtyRisk, QtyLvg)`
  contract and its PnL/balance calculations include point value and lot size.
- Historical open PnL uses the candle close at the drawing's right edge; a
  drawing extending into the future uses the latest close.
- Numeric inputs must allow temporary drafts like empty text, `-`, or `.`
  without committing them as zero.

## Run

From `frontend` under Ubuntu WSL with Node 24.15 and installed dependencies, run

```bash
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test "tests/position/**/*.test.{ts,mjs}"
```

Use `npm test` for Vitest and the full inherited Node suite. See the
[frontend handoff](../../../docs/development/frontend-handoff.md) for browser
scope and [current results](../../../STATUS.md) for acceptance evidence.

## Add Cases

Add tests here when changing:

- `src/components/chart/drawing/tools/positionMetrics.ts`
- `src/components/chart/drawing/tools/positionGeometry.ts`
- `src/components/chart/drawing/tools/positionInput.ts`
- `src/services/positionLotSizing.ts`
- Long/Short Position settings fields for `Ticks`, `Price`, or `Entry price`
- Position labels that display tick count or price
- Position handle movement, resize behavior, or body dragging
- Position drawing to Trade ticket prefill behavior
- Position drawing to Trade ticket lot/quantity prefill behavior
- Leverage-capped drawing quantity parity between chart labels and Trade ticket
- Symbol metadata that changes tick size or price formatting

Prefer testing the shared math helpers instead of duplicating component-level
logic.  The UI should consume the helpers, not reinvent tick/price or lot
sizing conversion.
