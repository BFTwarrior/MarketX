# Trade Tests

This folder contains TypeScript tests for the bottom Trade ticket and simulator
risk math.

## Run

From `frontend` under Ubuntu WSL with Node 24.15 and installed dependencies, run

```bash
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test "tests/trade/**/*.test.{ts,mjs}"
```

Use `npm test` for Vitest and the full inherited Node suite. See the
[frontend handoff](../../../docs/development/frontend-handoff.md) for browser
scope and [current results](../../../STATUS.md) for acceptance evidence.

## Add Cases

Add tests here when changing:

- Trade ticket input parsing,
- formatted price prefill from chart tools,
- Size / Risk / Reward / R:R calculations,
- simulator order risk math,
- pending Limit / Stop order ticket behavior.

Keep component UI thin. Shared parsing and math should live in small helpers so
the ticket, chart tools, and tests all use the same contract.
