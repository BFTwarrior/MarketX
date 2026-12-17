# MarketX — Agent Guide

This guide applies to the MarketX repository. The owner's current instructions
take precedence. The [founding charter](docs/founding-charter.md) records
decisions and their history. Use the current rules below for daily work.
Keep both documents aligned when the owner changes a rule.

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
- **GitHub is the shared baseline.** Report the remote revision, local
  commits and uncommitted changes separately. Preserve work in progress,
  including changes from other conversations. Local commits do not
  authorize a push.

## Current milestone boundary

- The current milestone is frontend migration. Vite and Edge provide a
  development preview. The read-only public market-data proxy and isolated
  acceptance routes are preview tooling. Keep them out of the desktop
  shell/kernel interface and installer.
- Never fabricate preview candles or quotes. Do not implement a Rust
  backend, market-data service or persistence backend until explicitly
  authorized by the owner.

## Architecture: target desktop kernel and shell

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

## Frontend reference

- X in these instructions means the owner's read-only frontend at
  `F:\项目\MT5-trading view（旧项目）\源码\MarketLens\frontend`.
  In Ubuntu use `/mnt/f/项目/MT5-trading view（旧项目）/源码/MarketLens/frontend`.
  Quote the path. Edit only the current MarketX checkout.
- Verify the reference path, revision and relevant local changes before use.
  The reference HEAD on 2026-12-16 was `a18f9762`. The original inventory
  and legacy guardrail registration use `3b484e9`. Keep that provenance.
  If the reference is unavailable, flag the gap instead of silently switching
  sources. See the [migration map](docs/behavior/frontend-migration-map.md).
- The local folder name MarketLens identifies the owner's old checkout.
  The separate upstream project DEVfancybear/MarketLens remains excluded.
  Preserve explicit owner decisions and verified MarketX changes when
  comparing inherited behavior. Never restore an older behavior blindly.
- Preserve X's aligned icons, chart appearance, measurements, pixel positions,
  tested interactions, existing components, and relevant owner-authored design
  and behavior notes when they fit the target shell. Follow verified rules such
  as dimming an item versus omitting it entirely. Resolve inconsistent styling
  in place; do not redesign or replace aligned parts. This is a targeted
  consistency refactor: preserve the icons the owner has compared, including
  their assets, sizes, and measured pixel positions.
- For inherited behavior, follow explicit owner decisions and verified
  MarketX changes first. Preserve owner-confirmed measurements. Otherwise
  inspect the current owner-authored X code. Tests, notes, screenshots and
  the TradingView design-spec skill help resolve gaps. Investigate conflicts
  before changing behavior or assertions.

- Violet is explicitly rejected as the product's primary/brand color. Use the
  current X blue accent and measured TradingView-aligned values. The old
  owner-authored frontend/design-system/marketlens/MASTER.md is historical
  where it prescribes violet as the brand or a 56px toolbar. Keep purple only
  for existing chart/data semantics that already assign it that role.
- Adapt the existing frontend incrementally where Next.js, Go, HTTP, browser
  storage, or browser-only assumptions cross the new Tauri/Rust boundary.
  Reuse owner-authored code wherever compatible; shell/kernel communication
  remains through Tauri invoke.
- Keep upstream code, branding, keys and design conventions out of MarketX.
  Migrate existing owner-authored keys explicitly when changing namespaces.
- New code follows the English naming rules below. Existing X code may retain
  its established identifiers unless a boundary migration requires a change.
  Only registered legacy exceptions apply, subject to the checks below.

## Task delegation and frontend visual acceptance

- Before delegating any task, the lead must give each agent a detailed brief
  covering the goal, scope, permitted files, exclusions, dependencies,
  deliverables and acceptance checks.
- For frontend work, the lead must attach relevant screenshots whenever they
  can be provided. Label the current and target views, viewport, zoom, region
  and affected components. Make sure the agent can access the references.
- Before the agent starts design or implementation, the lead must describe
  each button and menu item. State its purpose,
  action, data source, layout, icon, dimensions, typography, spacing and
  normal, hover, selected and disabled states as applicable. Reference existing
  components for shared behavior. Resolve missing details with the lead before
  implementing them. Do not invent visual details or interactions.
- Match the reference at pixel level. Compare at the same viewport and zoom,
  check controls in their relevant states and report any unverified differences.
- Respect confirmed omissions. For deferred or unsupported controls that
  belong in the layout, keep them visible and disabled. Reuse the gray
  treatment of the chart context menu, including its icons and labels. Keep
  the action name and any genuine shortcut. Omit availability badges, suffixes
  and explanatory tooltips in every language. Block pointer and keyboard
  activation and expose the disabled state to assistive technology.

## Naming

- All new identifiers in English, following each language's community
  conventions. Unified product identifier: `marketx`. Display name:
  `Market X`. New storage keys: `marketx.*`. User config directory: `MarketX`.
- All source-code comments and docstrings must be written in English,
  including comments translated from migrated source. Keep localized UI copy
  in its intended product language; do not confuse user-facing text with
  comments.
- Rust: modules/functions `snake_case`, types `PascalCase`.
  TypeScript/React: components `PascalCase`, hooks `useXxx`, other
  files/functions `camelCase`, types `PascalCase`.
- Do not add MarketLens to product identifiers, filenames, new storage keys, or UI
  branding. Docs may name MarketLens when distinguishing the upstream project.
  Existing X identifiers are owner-authored, not upstream residue. Migrate active
  storage namespaces only through a documented, data-preserving path.

## Code size and hard limits

- **No length-only remediation within the applicable limit, including
  equality.** Do not open a repair task, require split justification, block
  delivery or refactor solely because a target is exceeded. A concrete
  defect or an explicit owner request can still require a change.
- Ordinary handwritten files target 400 lines. Up to and including 800
  lines is allowed. Above 800, block merging unless a verified exception
  applies. Only genuine test files have a 1,200-line file limit.
- Evaluate functions independently, including those in tests. The target
  is 80 lines and the inclusive limit is 120. Split new or changed
  functions above 120. The exact historical baseline below still applies.
- Existing registered exclusions cover verified generated code, static
  language packs, data or constant tables and database migrations. Follow
  the exception review below. An advisory warning needs no exemption.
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

## Exception review before commit or merge

1. Inventory every changed or moved source file, including files skipped by
   the scanner. Check actual contents, responsibilities, file and function
   lengths, and duplication. Review line limits, duplication and naming
   separately. An exception applies only to its documented check.
2. A directory, suffix, test marker or old-project origin alone cannot
   justify an exception. Verify generated output against its generator.
   Restrict size exclusions to generated output, language packs, data or
   constant tables and database migrations. Apply the 1,200-line ceiling
   only to actual tests. Handwritten logic in mixed files follows ordinary
   limits, including geometry, data processing, locale selection and DOM
   updates. Separate data from logic by responsibility when needed.
3. For legacy findings require one exact path, matching SHA-256 and the
   specific finding code in `tools/guardrails/legacy-baseline.json`.
   A move, content change or missing match invalidates that suppression.
   Reassess the file under normal rules. Never refresh hashes, reclassify
   files, broaden globs or raise thresholds to clear a failing check.
4. Review classification and any unsupported file types manually. Check
   every exclusion against the scope of its rule. Record the path, rule,
   evidence, reason and review trigger for each claimed exception.
   Resolve unjustified exceptions and hard failures in scope before
   committing. Report unrelated blockers.
   New or expanded exceptions require explicit owner approval and a
   charter amendment. Never bulk-register an import.

### Running the checks

The owner's testing scope governs all commands below, including commands
in linked guides and skills. While testing is paused, use read-only review
of existing evidence. Do not start local suites, builds, guardrail runs or
browser checks. Leave changes missing required verification pending.
Prose-only edits can be verified by inspecting the text, links and diff.
An authorized push can still trigger the repository's automatic CI.

- Use a full Git checkout containing `46c6d1e` and install both root and
  frontend lockfiles. Run `npm run test:guardrails` and `npm run guardrails`
  from the root for code verification when tests are authorized. The
  scanner checks frontend and crate sources. Only five
  named static locale packs currently qualify for automatic size exclusion.
  All product, test and locale directories participate in duplication checks.
- Distinguish advisory targets from hard violations and inherited debt.
  JS/TS use the TypeScript parser. Rust uses lexical block matching and
  needs manual review for macros and complex syntax.
  The check rejects new or changed functions past 120 lines. Identical function
  text at the same path in `46c6d1e` remains reported as existing debt, with
  occurrence counts bounded by that revision. Do not expand this baseline.
- For new source paths since that revision, run
  `npm run guardrails -- --record-archive` before the final graph build.
  It reads the pinned private archive locally (override the repository root
  via `MARKETX_ARCHIVE`). Inspect the public file hashes in
  `tools/guardrails/archive-checks.json`. CI checks those hashes only.
  The reviewer must verify the local comparison output. Never hand-edit
  evidence or provide the private checkout to an untrusted workflow.
- Build the graph from the intended tracked tree without concurrent edits.
  Run `codebase-memory-mcp cli index_repository --repo-path "$PWD" --name MarketX --mode full --persistence true`
  in an isolated cache. Check both snapshot files and rerun the guardrails.
  The first scan can report stale graph entries until this rebuild.
  The final scan verifies the embedded file hashes for product sources and
  guardrail scripts/configuration. A timestamp or blank commit field cannot
  establish source parity.

## Mandatory skills

- **UI / chart work**: read the repository-local TradingView design-spec skill
  (tradingview-design-spec/SKILL.md) before touching any interface or chart.
  Use its measurements as a reference when they agree with the current X
  implementation, subject to the evidence order in Frontend reference.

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
- **Code graph**: build the codebase-memory index before code work. After changing
  indexed inputs, refresh and commit the matching snapshot as described
  above. Prose-only edits outside the index need no generated changes.

## Test integrity

- Use the evidence order in [Frontend reference](#frontend-reference).
  A failing test can reveal a product defect or a stale expectation.
  Identify which one is wrong before editing. Never change verified behavior
  to satisfy an unverified assertion, or weaken a valid check to get a pass.
- Derive new and updated assertions from inspected implementation or an
  explicit owner decision. Do not copy expectations blindly from old tests,
  documentation, or a design-spec skill. Record confirmed test defects and
  their correction in docs/development/error-log.md.
- Inspect the test runner configuration and report the actual files and test
  count discovered when running tests. A scoped, single-file, or empty test run is not a full
  suite; never describe it as one.

## Guardrails — four layers, do not loosen

1. **Docs**: this file and the founding charter state the rules.
2. **Scripts**: checks live in `tools/guardrails/` with thresholds in one
   config; line-count, duplication, and naming checks run from there.
3. **CI**: the Guardrails workflow runs on pull requests and pushes to
   `main`. A failing required check blocks merging.
4. **Platform**: require the checks in branch protection. CODEOWNERS lists
   owner-reviewed paths, including this guide, workflows and guardrail tools.
   The charter still requires owner approval for rule changes even though
   it has no dedicated CODEOWNERS entry. Verify platform settings before
   reporting enforcement.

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

## Error log

- Maintain the append-only project error log at
  docs/development/error-log.md. Proactively record implementation,
  runtime, build, test, guardrail, and tooling errors as they occur; do not
  wait for the owner to ask.
- Each entry must state the date, area, observed symptom, known cause,
  correction or next action, verification, and current status. Add a concise
  follow-up entry when an unresolved error is fixed.
- Write every error-log entry in English. Keep reports factual and concise,
  and never include credentials, tokens, or other secrets.

## Working agreements

- Development environment: WSL only for repository inspection, edits, search,
  Git, builds, and tests. Windows paths are accessed through WSL mounts when
  needed. Windows is the first platform (MT5); do not spend founding-phase
  effort on cross-platform extras.
- Commit verified, independently reviewed work locally by explicit path.
  Inspect the staged diff and preserve other contributors' staged and
  unstaged work. Never use an indiscriminate `git add .`.
- Push only with explicit owner authorization after independent sensitive
  data review of the outgoing history. Verify file inventories, sizes and
  hashes before pushing. Read back the remote branch and compare commits.
- When an owner instruction conflicts with this guide, the instruction
  wins for that task. Record lasting rule changes in the charter.
