# Repository agent instructions

## Mandatory codebase-memory startup

This repository uses `codebase-memory-mcp`. Before inspecting or changing code, every coding agent
must complete the startup gate below. Do not begin implementation from grep, glob, or ad-hoc file
reads alone.

1. Call codebase-memory-mcp's `list_projects` (not Codex's task/project listing), select the graph
   whose `root_path` matches this repository/worktree, and call `index_status` to confirm that it
   is ready.
2. If the matching project is missing or stale, call `index_repository` with the absolute
   repository root and wait for indexing to finish.
3. Run at least one task-relevant graph query before editing:
   - use `get_architecture` for unfamiliar or cross-cutting work;
   - use `search_graph` to locate symbols, routes, types, and modules;
   - use `trace_path` for caller/callee and dependency impact;
   - use `get_code_snippet` for the exact definitions that will be changed.
4. Read the exact source files returned by the graph before editing them. The graph is discovery
   evidence; current source remains authoritative.
5. For non-code text, configuration, generated files, missing graph results, or exact string
   searches, fall back to `rg` and direct file reads.

At session start, after compaction, and before delegating code work, repeat the project/status
check. Pass the selected project, relevant qualified symbols, paths, and call-chain findings to
subagents. If MCP is unavailable, say so explicitly, read `docs/CODEBASE_MEMORY.md` plus the
relevant architecture/package documentation, and inspect the required source before editing.

See `docs/CODEBASE_MEMORY.md` for installation, maintenance, verification, and recovery commands.

## Evidence-first workflow

The `old-coder` skill was deleted on 2026-11-13 and the user dropped its SPEC deliverable on
2026-11-14. Do not look for the skill, do not wait for a SPEC approval, and do not stall when either
is missing. What still applies — TDD, the risk-calibrated gauntlet, and EVIDENCE — is spelled out
below and must be followed directly, for every coding agent and subagent.

After completing the codebase-memory startup gate above:

1. Size the task (Tier 1 light / 2 normal / 3 high-risk) to decide how much verification it needs.
   **No SPEC document is required** (see "SPEC requirement removed" below): state the acceptance
   criteria in the request thread or in EVIDENCE instead of writing a separate file.
2. There is no approval gate. Proceed once the scope is clear; ask the user when it is genuinely
   ambiguous instead of inventing requirements.
3. Use RED -> GREEN -> REFACTOR for behavioral changes. Bug fixes require a reproducing test that
   is observed failing before the fix. Do not edit assertions and implementation in the same step,
   weaken tests, invent results, or skip an applicable layer without recording the reason.
4. Run the complete risk-calibrated gauntlet. Persist a single rerunnable entry-point command and
   retain relevant reports and failure output.
5. Write EVIDENCE to a file at the end. Map every acceptance criterion and invariant to a test or an
   explicitly unverified/skipped layer, report exact results from one fresh final run, identify the
   source state and toolchain, and list every limitation honestly.

A failing gauntlet blocks completion, commit, and push unless the user explicitly accepts the
reported blocker. The codebase-memory requirement and this workflow are cumulative: codebase-memory
governs discovery, this loop governs TDD and evidence. Before delegating code work, the parent agent
must pass the task scope and acceptance criteria, the risk tier, required gauntlet layers, graph
project and relevant symbols/paths, and tell the subagent that no SPEC is expected.

### SPEC requirement removed (2026-11-14, user decision)

The user dropped the SPEC deliverable for this project: do not create `SPEC*.md` files, do not wait
for SPEC approval, and do not ask for one. TDD, the risk-calibrated gauntlet, and EVIDENCE are
unchanged. Existing SPEC/EVIDENCE files remain read-only history; `文档\SPEC\` was retired, so new
task records live under `文档\任务记录\<date>-<task>\`.

## Production backend commands

Two commands are production entrypoints. Neither replaces the other; pick by whether the host should
build from source.

### Build from source (unchanged meaning)

When the user says **build backend production** or **run backend**, execute this command from the
repository root on the Windows production host:

```powershell
.\run-backend-production.ps1
```

Use no switches in the normal case. Do not substitute `build-production.ps1`, a direct `go build`,
`api.exe`, or individual Python bridge commands; those are artifact-build or manual-recovery paths.
The canonical runner owns pull, MT5 runtime provisioning, staged API build, forward migration,
safe restart, and local/public health gates. Port `8787` is browser/account-local and is not part of
the multi-user backend runner.

### Deploy a CI-built artifact

When the user says **deploy backend**, or asks to ship a build without compiling on the host, run:

```powershell
.\tools\deploy-backend.ps1
```

It downloads the artifact GitHub Actions already built, verifies it against `SHA256SUMS`, refuses a
commit that does not match the checked-out `HEAD` unless `-AllowCommitMismatch` is given, migrates
forward with the packaged `migrate.exe`, and then delegates the restart to the canonical runner with
`-SkipPull -SkipBuild -SkipMigrations`. This is the documented reason those three switches exist, so
using them through this script is not recovery behaviour. The deploy script rolls binaries back on a
failed restart; it never rolls migrations back.

Do not modify `run-backend-production.ps1` to accommodate the deploy path: keeping the runner as the
single implementation of restart, MT5 startup and health gating is the point of the delegation.

Outside that delegation, use `-SkipPull`, `-SkipBuild`, `-SkipMigrations`, or
`-SkipPublicHealthCheck` only when the user explicitly requests recovery behavior or the production
runbook documents the reason.
