# MarketX — Agent Guide

This file is the global prompt for every agent working in this repository.
It states the project's non-negotiable rules. If a rule here conflicts with a
habit, a template, or an upstream project's convention, this file wins.
The founding charter (`docs/founding-charter.md`, in Chinese) is the decision
record behind these rules; this file is the operational summary agents must
follow day to day.

## What this project is

- **Market X** is a desktop trading terminal for traders, built from scratch.
- Form: **Tauri** desktop app — a Rust core plus the system WebView. No
  Electron-style bloat; the installer stays in the CC Switch size class
  (a few MB to tens of MB).
- The previous codebase lives in **BFTwarrior/MarketX-Archive** (private).
  During the transition it remains the owner's live trading version —
  necessary maintenance only, no new features — and serves as the
  reference implementation for behavior and regression comparison. It
  becomes a read-only archive once the new version takes over live trading.
  The upstream project (MarketLens by DEVfancybear) is severed completely:
  no merges, no tracking, no PRs. Only the MIT license notice is retained,
  as the license legally requires.
- **GitHub is the single anchor of truth.** Code state is whatever is on
  GitHub. Local and Drive copies are working copies. Unpushed changes count
  as nonexistent.

## Architecture: kernel and shell

- **Kernel (Rust core)** owns data, computation, execution, and storage:
  market-data store, chart computation, Pine engine, MT5 execution,
  accounts/settings, persistence (SQLite, `marketx.db`). The kernel must be
  independently testable without the UI.
- **Shell (React in the WebView)** owns presentation and interaction only.
- Shell and kernel communicate **only** through Tauri commands (`invoke`).
  There is no Go backend, no sidecar, and no local HTTP service. Do not
  reintroduce one.
- Crates: `marketx-core`, `marketx-pine`, `marketx-mt5`, `marketx-store`
  (kebab-case by layer). EA name: `MarketXExecutionEA`.

## Frontend — rewritten from scratch

- The frontend (shell) is rewritten from scratch, like the kernel
  (owner decision, 2026-12-09, reversing the earlier carry-over plan: the
  old frontend carries too much upstream residue and its TradingView
  styling is not pure). The old frontend is a behavioral specification and
  experience source only — study it, do not copy its code into this repo.
- The new frontend talks to the kernel through Tauri `invoke` from day
  one. All storage keys are `marketx.*`; no MarketLens naming, keys, or
  design-system directories anywhere in the frontend.
- Visual and interaction work follows the TradingView design-spec skill
  (see Mandatory skills) as the single standard, measured item by item.
- All frontend files are fully subject to the code-size and duplication
  rules below. There is no inherited-code exemption.
- Drawing tools and candlestick patterns are rebuilt as part of the
  frontend, each in **one folder per tool/pattern** (implementation,
  property panel, tests in the folder). The old implementation's verified
  behavior, control-point design, and acceptance checklists are the spec.
- Pine indicators are maintained split into folders/modules, and shared as
  a **zip package** (script + dependencies + notes). The product imports
  these packages (auto expand/repack on edit, like docx) and must also
  import community single-file `.pine` scripts.

## Naming

- All new identifiers in English, following each language's community
  conventions. Unified product identifier: `marketx`. Display name:
  `Market X`. New storage keys: `marketx.*`. User config directory: `MarketX`.
- Rust: modules/functions `snake_case`, types `PascalCase`.
  TypeScript/React: components `PascalCase`, hooks `useXxx`, other
  files/functions `camelCase`, types `PascalCase`.
- No new MarketLens naming anywhere in code, files, or documents
  (the MIT license notice is the only exception).
- No `_v2` / `_new` / `_old` suffixes. No Chinese file or directory names.

## Code size — the alarm, not the goal

- Hand-written files: target **≤ 400 lines**; 401–800 is the yellow zone
  (review must ask whether a split by responsibility is due); **> 800 lines
  must not merge**. Single function: target ≤ 80 lines, must split past 120.
- Registered exemptions: generated code, i18n packs, data/constant tables,
  DB migrations; tests relaxed to 1,200 lines.
- Tiny pass-through fragment files are also bloat. Split by responsibility;
  the criterion is "one file, one clearly statable job". Line count is the
  alarm, not the purpose.
- **Line count is never the goal.** Simplification follows the
  `code-simplification` skill (see Mandatory skills): reduce complexity and
  improve readability while preserving behavior. Clarity over cleverness —
  never compress code into something untidy or hard to read just to save
  lines.

## No stacking

- No patching over patches. When a bug or a bad design is found, rewrite the
  affected file/module to a clean state instead of wrapping another
  workaround around it. When the same logic is about to receive its second
  patch, stop and evaluate a rewrite; record the conclusion in EVIDENCE.
- One copy of anything: replacements delete the old file. Dead code and dead
  files are removed on the spot; history belongs to Git, not the tree.

## Duplication control

- Cross-repo check against the MarketX-Archive snapshot: a new file with
  **> 40% token similarity** to any old file blocks review and must be
  explained. In-repo duplication must stay **< 3%** (jscpd in CI).
- Registered exemptions: protocol constants, interface/type definitions,
  test scenarios, and i18n data.

## Mandatory skills

- **UI / chart work**: the TradingView design-spec skill
  (`tradingview-design-spec/SKILL.md`) must be read before touching any
  interface or chart, and its measurements are the acceptance standard.
- **Coding skills**: the `agent-skills` pack (Addy Osmani,
  `addyosmani/agent-skills`, pinned version) is this project's standard
  skill library, vendored into the repo. Five skills are **mandatory** in
  their situations:
  - `code-simplification` — for any refactoring or simplification.
  - `code-review-and-quality` — review before any merge.
  - `incremental-implementation` — implement in thin, verifiable slices.
  - `debugging-and-error-recovery` — systematic debugging, no guessing.
  - `test-driven-development` — for logic work and bug fixes.
  The remaining skills in the pack are available on demand, not mandatory.
- **Code graph**: codebase-memory is mandatory. Build the graph before
  starting work, keep it in sync after changes, and commit the snapshot
  (`.codebase-memory/`) with the code. A module whose graph and code
  disagree is not done.

## Guardrails — four layers, do not loosen

1. **Docs**: this file and the founding charter state the rules.
2. **Scripts**: checks live in `tools/guardrails/` with thresholds in one
   config; line-count, duplication, and naming checks run from there.
3. **CI**: GitHub Actions guardrail checks run automatically on PRs and
   block merging when red (an explicit exception to the old repo's
   manual-CI habit).
4. **Platform**: branch protection requires the guardrail checks;
   CODEOWNERS assigns `.github/workflows/`, `tools/guardrails/`, and this
   file to the owner.
Agents must never loosen, delete, or route around a guardrail. Any change to
a rule requires the owner's explicit approval and a charter amendment.
Guardrails are in place before the first business module is written.

## Versioning

- The new project starts at **0.0.1** (the scaffold is 0.0.1). Releases bump
  only the patch digit. Minor/major bumps happen only on the owner's
  explicit instruction — never on an agent's own initiative.

## Documents

- User-facing documents in Chinese; project-internal documents in English.
  File and directory names always in English.
- One status file only (`STATUS.md`). Task evidence goes to the task-record
  convention in the charter, not into new ad-hoc status files.

## Working agreements

- Development environment: Windows + WSL. Agents run on the Windows side;
  code and builds live in WSL. Windows is the first platform (MT5);
  do not spend founding-phase effort on cross-platform extras.
- No automatic commit or push without the owner's instruction for that
  change. Never `git add .` blindly; verify file inventories (sizes/hashes)
  before pushing, and read back after pushing.
- The owner is the first user and the quality baseline. When a rule in this
  file and the owner's direct instruction conflict, the owner's instruction
  wins for that task — and the conflict gets recorded in the charter.
