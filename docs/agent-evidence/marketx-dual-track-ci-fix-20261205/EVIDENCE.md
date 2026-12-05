# MarketX DrawingLayer CI fix evidence

## Change

Base checkout: `BFTwarrior/MarketX`, branch `main`, HEAD `5c15b7e`.

Removed the obsolete dual-track adapter, preview, bridge, and related tests. The user listed `useDrawingLayerBridge.ts`, which was already absent at the base commit; the checked-out legacy preview was `frontend/src/components/chart/drawing/deepentropyLivePreview.ts` (the requested `drawing/renderer/` location did not exist). Removed the actual legacy files and the mutation-check script that only exercised that deleted path.

The recent DrawingLayer split commit left nine imported modules out of the tree. Reconstructed the hooks and overlay components from the pre-split DrawingLayer implementation and the current interaction/runtime APIs:

- `useDrawingLayerState.ts`
- `useDrawingCoordinates.ts`
- `useDrawingTextEditor.ts`
- `useDrawingViewportActions.ts`
- `useDrawingRedrawScheduler.ts`
- `useDrawingLayerCommands.ts`
- `DrawingLayerOverlays.tsx`
- `useDrawingOverlayTargets.ts`
- `useDrawingInteractionStateReader.ts`

Kept the current canvas interaction manager and renderer as the drawing implementation. No dependency on `lightweight-charts-drawing` was reintroduced.

The test runtime loaders now resolve their frontend root from the compiled test location and transpile imported TypeScript helpers. The replay-delivery check list was updated to stop linting removed source files.

## Acceptance criteria

- All legacy dual-track files present in the base tree are deleted.
- Searches of `frontend/src`, `frontend/tests`, `frontend/tools`, and `.github` find no imports or runtime references to the deleted module names.
- `frontend/package.json` and `frontend/package-lock.json` contain no `lightweight-charts-drawing` dependency or package entry.
- The three user-specified conventions remain unchanged: `--font-sans` starts with Segoe UI, TimeframeSelector uses `text-xs` for 12px, and trade entry opens through `tradeEntryRef.showModal()`.
- The replay-client-boundary test passes.

The lockfile was refreshed with `npm install`; unrelated npm rewrites to optional platform metadata were discarded, keeping the lock diff to the package-name correction and removal of the unused dependency. A clean `npm ci` passed against that lockfile.

## Verification environment and results

All repository commands ran inside WSL Ubuntu with Node `v22.23.5` and npm `10.9.9`.

| Command | Result |
| --- | --- |
| `npm install` | Passed; lockfile synchronized |
| `npm ci` | Passed |
| `npm run test:build` | Passed |
| `npm run test:unit` | Passed, 1,515 tests |
| `npm run typecheck` | Passed |
| `npm run build` | Passed |
| `npm run check:replay-client-boundary` | Passed, 3/3 tests |
| `git diff --check` | Passed |

npm reported 24 audit advisories (9 moderate, 12 high, 3 critical); these did not fail installation and are unrelated to this cleanup.

## Reproduction

From the WSL repository root, run:

```bash
bash docs/agent-evidence/marketx-dual-track-ci-fix-20261205/verify.sh
```

The script reruns `npm ci` and every required test/build gate, then the replay-client-boundary check. Full output is in `verification-wsl.log`.

The repository instructions called for codebase-memory MCP context. That MCP server and CLI were unavailable in this session, so the repository's documented fallback was followed: read `docs/CODEBASE_MEMORY.md` and inspect the source and Git history directly.
