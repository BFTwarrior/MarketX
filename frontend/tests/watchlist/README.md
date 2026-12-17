# Watchlist Tests

Pure Watchlist state/layout tests live here. Keep section rename/delete/reorder behavior in
`src/store/watchlistLayout.ts` so UI, persistence, and future backend sync can share the same index
rules.

From `frontend` under Ubuntu WSL with Node 24.15 and installed dependencies, run

```bash
TSX_TSCONFIG_PATH=tests/tsconfig.json node --import tsx --test "tests/watchlist/**/*.test.{ts,mjs}"
```

Use `npm test` for Vitest and the full inherited Node suite. See the
[frontend handoff](../../../docs/development/frontend-handoff.md) for browser
scope and [current results](../../../STATUS.md) for acceptance evidence.

The Node tests cover partial catalogs, active-list write order and deletion
during creation. Vitest also checks projection, previous close and availability.
