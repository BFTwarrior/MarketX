# Project Error Log

This append-only log records actionable implementation and tooling errors,
their causes, corrections, verification, and status. All entries are written
in English.

## 2026-12-09 - Lightweight Charts dependency added at repository root

- Area: npm dependency management.
- Symptom: lightweight-charts was added to the repository-root package
  instead of the frontend package.
- Cause: The install command ran from the repository root.
- Correction: Removed the root dependency and installed the pinned package
  from frontend/.
- Verification: The root package has no direct lightweight-charts
  dependency; frontend/package.json and its lockfile pin version 5.2.0.
- Status: Resolved.

## 2026-12-09 - Guardrail scanner reported false non-ASCII identifiers

- Area: frontend naming guardrail.
- Symptom: Visible JSX text and regular-expression literals were reported as
  non-ASCII identifiers in five imported source files.
- Cause: The scanner did not distinguish JSX text and regex literal contents
  from JavaScript identifiers.
- Correction: Updated the scanner to skip those contents while retaining
  checks for JSX attributes, JavaScript expressions, and template
  interpolations.
- Verification: The focused guardrail suite passed 18/18 tests; a targeted
  rescan of the five affected files reported no identifier findings.
- Status: Resolved.

## 2026-12-09 - Exact-match edit missed the TradingView guidance

- Area: agent instruction documentation.
- Symptom: A scripted replacement for the TradingView skill paragraph stopped
  because the expected paragraph did not match the Markdown source exactly.
- Cause: The source paragraph included inline Markdown delimiters that the
  replacement pattern omitted.
- Correction: Updated the measurement sentence after confirming its section,
  and added the evidence-precedence rule separately.
- Verification: Read back the updated AGENTS.md section and ran git diff
  --check successfully.
- Status: Resolved.

## 2026-12-09 - Exact-match edit missed the naming rule

- Area: agent instruction documentation.
- Symptom: A scripted insertion for the English comment rule stopped because
  its expected naming paragraph did not match the Markdown source.
- Cause: The source used inline Markdown formatting that the pattern omitted.
- Correction: Inserted the rule next to a stable Rust naming marker and
  replaced the TradingView paragraph by its section boundaries.
- Verification: Read back the updated instruction section and ran git diff
  --check successfully.
- Status: Resolved.

## 2026-12-09 - Guardrail baseline patch script stopped before writing

- Area: guardrail baseline tooling.
- Symptom: The first scripted edit stopped at an assertion while locating the
  identifier-pattern insertion point; no files were written by that attempt.
- Cause: The exact-match needle was brittle for the identifier pattern.
- Correction: Located the unique pattern line by its stable declaration prefix
  and retried the edit.
- Verification: The focused guardrail suite passed 18/18 tests, and a scan of
  all 771 X frontend source files showed no remaining baseline findings.
- Status: Resolved.

## 2026-12-09 - Comment inventory launcher used unavailable encoding APIs

- Area: frontend comment inventory tooling.
- Symptom: Early inventory launchers stopped before scanning because the
  orchestration runtime did not expose TextEncoder or btoa.
- Cause: The temporary launchers assumed browser encoding APIs were available.
- Correction: Used a PowerShell here-string piped to WSL Python and removed the
  unavailable APIs from the launch path.
- Verification: Babel and PostCSS completed the final comment inventory with
  zero parser errors.
- Status: Resolved.

## 2026-12-09 - Comment inventory used an incorrect root path

- Area: frontend comment inventory tooling.
- Symptom: The parser exited with ENOENT while scanning a duplicated
  frontend/frontend/src path.
- Cause: The runner used frontend/ as its working directory but resolved scan
  roots as repository-relative paths.
- Correction: Resolved the repository root as the parent of the frontend
  working directory.
- Verification: The final Babel and PostCSS inventory completed with zero
  parser errors.
- Status: Resolved.

## 2026-12-09 - Comment scanner selected an unavailable TypeScript enum

- Area: frontend comment inventory tooling.
- Symptom: The parser runner stopped with a TypeError when reading
  ScriptKind.TSX.
- Cause: The installed TypeScript module did not expose that enum through the
  runner entry point.
- Correction: Switched to Babel AST parsing for TypeScript/TSX/JavaScript and
  PostCSS parsing for CSS.
- Verification: The final inventory completed with zero parser errors.
- Status: Resolved.

## 2026-12-09 - Comment scanner regex overmatched English comments

- Area: frontend comment inventory tooling.
- Symptom: An early parser-based scan reported English comments as CJK matches.
- Cause: The temporary scanner regex contained doubled backslashes and matched
  regex syntax characters instead of Unicode script properties.
- Correction: Fixed the Unicode property escapes and reran the parser-based
  inventory.
- Verification: The corrected scan found 87 CJK comments in 49 files with
  zero parser errors.
- Status: Resolved.

## 2026-12-09 - Exact-match logging script had a template parse error

- Area: error-log update tooling.
- Symptom: A logging script did not execute because Markdown backticks ended
  its JavaScript template literal.
- Cause: The script embedded unescaped Markdown delimiters in a template.
- Correction: Removed the nested delimiters and used a plain-text WSL write.
- Verification: This file was rewritten as ASCII English and passed the
  non-ASCII scan and git diff --check.
- Status: Resolved.

## 2026-12-09 - Theme audit commands had quoting failures

- Area: frontend theme audit tooling.
- Symptom: An inline Python scan stopped with a syntax error, and a diff
  command split the X path containing a space into extra arguments.
- Cause: Nested PowerShell/WSL quoting truncated the inline script, and the
  diff paths were not passed as single arguments.
- Correction: Piped the scanner through a PowerShell here-string and quoted
  complete WSL paths for comparisons.
- Verification: The purple-color scan completed for both source trees; all
  12 purple-bearing source files compared were identical to X, and active
  theme accents were confirmed blue.
- Status: Resolved.

## 2026-12-09 - Error log append used incompatible Windows encoding

- Area: project error log.
- Symptom: Several appended headings were corrupted by encoding conversion.
- Cause: Unicode text passed through the PowerShell-to-WSL pipeline did not
  arrive as UTF-8.
- Correction: Rebuilt the full log using ASCII-only text through WSL Python.
- Verification: The log is English-only, has no non-ASCII bytes, and passes
  git diff --check.
- Status: Resolved.

## 2026-12-09 — X chart inspection and edit launcher errors

- Area: chart source inspection and documentation edit tooling.
- Symptom: A WSL inspection command omitted frontend/src; the edit payload exceeded the process argument limit; a first script stopped on non-UTF-8 bytes in the existing error log; and a corrected script stopped on a malformed range-section marker before writing any target file.
- Cause: Incorrect path prefix, oversized launcher payload, non-UTF-8 legacy log bytes, and an escaped-newline marker mismatch.
- Correction: Corrected the source path, split the payload, append the log by bytes, fix the marker encoding, and rerun the document updates.
- Verification: Read timeNavigationApi.ts and ChartTimeToolbar.tsx; both define range shortcuts as viewport-only and do not switch chart timeframe. The documentation update passed git diff --check.
- Status: Resolved.

## 2026-12-09 - X source inspection used an incorrect path

- Area: frontend source audit.
- Symptom: A read-only lookup returned file-not-found for a MarketX-like
  services path under X.
- Cause: The actual X source path includes frontend/src/.
- Correction: Queried the exact source path under frontend/src/services/.
- Verification: Read the intended X source file.
- Status: Resolved.

## 2026-12-09 - WSL edit launcher exceeded the Windows command limit

- Area: documentation update tooling.
- Symptom: Windows CreateProcess returned OS error 206 before the WSL edit
  script started.
- Cause: The all-at-once command payload exceeded the Windows argument limit.
- Correction: Split the edit into shorter WSL script calls.
- Verification: The intended documentation edits completed and passed
  git diff --check.
- Status: Resolved.

## 2026-12-09 - Error-log bulk read rejected legacy bytes

- Area: project error log.
- Symptom: A bulk UTF-8 read raised UnicodeDecodeError at byte offset 4607.
- Cause: Earlier PowerShell-to-WSL appends had introduced non-UTF-8 bytes.
- Correction: Rebuilt the complete log through WSL Python using ASCII-only
  English text.
- Verification: The log contains zero non-ASCII bytes and passes git diff
  --check.
- Status: Resolved.

## 2026-12-09 - Documentation edit marker contained a literal escape

- Area: agent instruction documentation.
- Symptom: A scripted section replacement stopped at an assertion before
  writing any target files.
- Cause: The range marker contained a literal backslash-n instead of a newline.
- Correction: Corrected the marker and reran the documentation edit.
- Verification: The intended sections were read back and git diff --check
  passed.
- Status: Resolved.

## 2026-12-09 - Comment editor stopped on incomplete scan coverage

- Area: frontend comment translation.
- Symptom: The edit tool counted 60 of 87 comments and stopped before writing.
- Cause: The initial scan included frontend/src but omitted frontend/tests.
- Correction: Expanded the AST/PostCSS scan to cover both source and tests.
- Verification: The complete edit covered 87 comments in 49 files, followed by
  zero CJK comments and zero parser errors.
- Status: Resolved.

## 2026-12-09 - Comment validator used code-point offsets as UTF-16 offsets

- Area: frontend comment translation.
- Symptom: A validation pass reported mismatches before the first source
  write.
- Cause: The validator used Unicode code-point indexes against Babel UTF-16
  source offsets.
- Correction: Matched the validator's offsets to the parser's UTF-16 indexing.
- Verification: The 49-file comment-only rewrite had identical non-comment
  text before and after; the final parser scan found zero CJK comments.
- Status: Resolved.

## 2026-12-09 - Temporary frontend edit command had a quoting failure

- Area: frontend comment translation tooling.
- Symptom: One PowerShell-to-WSL patch command failed before touching source.
- Cause: Nested shell quoting truncated the temporary command.
- Correction: Reissued the edit with a PowerShell here-string and direct WSL
  invocation.
- Verification: The intended comment-only changes completed and passed
  parser-based validation.
- Status: Resolved.

## 2026-12-09 - Code-graph lookup did not match the X export name

- Area: frontend icon source lookup.
- Symptom: A graph trace could not resolve DrawingRailControl in the X graph.
- Cause: The requested symbol name did not match the indexed X export.
- Correction: Switched to symbol search and direct source inspection.
- Verification: The exact DrawingRailControl.tsx and icon implementation were
  read from the X source tree.
- Status: Resolved.

## 2026-12-09 - Read-only icon audit commands had quoting failures

- Area: frontend icon source audit.
- Symptom: Two read-only WSL lookups failed while parsing nested quotes.
- Cause: The shell command did not preserve the rg expressions and paths as
  single arguments.
- Correction / next action: Rerun with direct rg arguments or a PowerShell
  here-string.
- Verification: Pending final source lookup.
- Status: Open.

## 2026-12-09 - Source-priority edit retained a duplicate legacy paragraph

- Area: global agent instructions.
- Symptom: The updated evidence-precedence block was followed by the old rule.
- Cause: The section replacement stopped at the first line break and preserved
  the remainder of the old paragraph.
- Correction: Removed the stale duplicate and kept one consolidated hierarchy.
- Verification: Read back the global rule and ran git diff --check successfully.
- Status: Resolved.
## 2026-12-09 - Read-only icon audit quoting issue resolved

- Area: frontend icon source audit.
- Symptom: Two read-only WSL lookups failed while parsing nested quotes.
- Cause: The shell command did not preserve the rg expressions and paths as single arguments.
- Correction: Re-ran the audit using direct WSL commands and inspected the exact X source files.
- Verification: X icon components used by the shell match their MarketX copies by SHA-256; the Moon and add-symbol artwork were checked against X source.
- Status: Resolved.

## 2026-12-09 - Frontend shell import required a Vite alias

- Area: frontend build configuration.
- Symptom: Importing the X toolbar reference icon failed because the @ alias was unresolved.
- Cause: The Vite scaffold did not define the alias used by migrated source.
- Correction: Added the @ to src alias in Vite configuration.
- Verification: The frontend build passed.
- Status: Resolved.

## 2026-12-09 - TypeScript 7 rejected baseUrl configuration

- Area: frontend TypeScript configuration.
- Symptom: TypeScript reported that baseUrl was no longer supported.
- Cause: The migrated path configuration used an option removed in TypeScript 7.
- Correction: Removed baseUrl and retained the paths mapping.
- Verification: Focused frontend tests and build passed.
- Status: Resolved.

## 2026-12-09 - Vite configuration referenced unavailable Node types

- Area: frontend build configuration.
- Symptom: Importing node:url from Vite configuration failed type checking.
- Cause: The scaffold did not include @types/node.
- Correction: Used URL-based path resolution without importing node:url.
- Verification: The frontend build passed.
- Status: Resolved.

## 2026-12-09 - WSL launch used an unregistered distribution name

- Area: WSL command execution.
- Symptom: A command targeting Ubuntu-24.04 did not start.
- Cause: The registered distribution name is Ubuntu.
- Correction: Reran the command using the registered Ubuntu distribution.
- Verification: Subsequent WSL inspection and frontend commands completed.
- Status: Resolved.

## 2026-12-09 - Drawing plus icon size differed from X source

- Area: frontend icon parity.
- Symptom: A source geometry assertion found the add-symbol plus was rendered at 16 pixels.
- Cause: The scaffold retained a placeholder size instead of the 24-pixel X control size.
- Correction: Set the plus to 24 pixels with X's 28-by-28 viewBox artwork.
- Verification: Focused App tests passed 8 of 8, and the frontend build passed.
- Status: Resolved.

## 2026-12-09 - Temporary edit helpers stopped before writing

- Area: frontend and comment edit tooling.
- Symptom: A WSL path mapping, shell quoting, and comment-range matching caused temporary edit helpers to stop before source writes.
- Cause: The helpers assumed a Windows path mapping, incomplete comment delimiters, and Unicode handling unsupported by the first script.
- Correction: Switched to direct WSL paths and parser-validated comment ranges; corrected the matching and encoding logic.
- Verification: No source changes were made by failed attempts; final comment edits changed comments only, with identical non-comment text and zero CJK comments.
- Status: Resolved.

## 2026-12-09 - Error-log scan started from a Windows path in WSL work

- Area: WSL repository inspection.
- Symptom: The first unified command was rejected with an invalid working-directory error before the shell started.
- Cause: A Linux repository path was passed as the Windows process working directory.
- Correction: Started PowerShell from its default directory and invoked WSL with an explicit cd to the repository.
- Verification: Git status and source inspection then completed in WSL.
- Status: Resolved.

## 2026-12-09 - X source lookup required quoting a path with spaces

- Area: read-only source inspection.
- Symptom: WSL interpreted the Desktop/X path as several cd arguments.
- Cause: The path was not quoted inside the WSL shell command.
- Correction: Quoted the complete Linux path and reran the lookup.
- Verification: X app page, provider, and layout sources were read successfully.
- Status: Resolved.

## 2026-12-09 - Frontend test command does not discover imported X tests

- Area: frontend test configuration.
- Symptom: The configured Vitest run passed 8 tests from one file, while 468 imported X test files were present under frontend/tests.
- Cause: vite.config.ts includes only src/**/*.test.ts and src/**/*.test.tsx.
- Correction / next action: Review the X test harness and its dependency/runtime assumptions before deciding which tests can be adapted and enabled. Compare every disputed expectation with current X source code.
- Verification: npm test -- --reporter=dot passed 8 of 8 discovered tests; the configured include pattern excludes frontend/tests.
- Status: Open.
## 2026-12-09 - Instruction patch used the WSL default directory

- Area: global agent instructions.
- Symptom: A Python patch could not find AGENTS.md.
- Cause: The WSL command started in the Linux home directory instead of the repository.
- Correction: Reran the patch with the repository's absolute WSL path.
- Verification: The test-integrity section now requires reporting actual test discovery scope and count.
- Status: Resolved.

## 2026-12-09 - Test inventory count corrected

- Area: frontend test inventory.
- Symptom: A preliminary error-log entry described all 468 files under frontend/tests as test files.
- Cause: The initial count used total files without separating test sources from fixtures and support files.
- Correction: Clarified that the directory has 468 files total, including 329 .test files, 39 .spec files, and 100 support/documentation/fixture files.
- Verification: X uses tsc6 plus Node's built-in test runner for unit tests and Playwright for browser specs; Vite currently discovers only the single App test under src.
- Status: Inventory count corrected; test-runner integration remains open.

## 2026-12-09 - Vite preview blanked on an unbundled Next.js environment reference

- Area: frontend-only browser preview.
- Symptom: Edge loaded the Market X document but rendered no terminal controls. Its console reported  from .
- Cause: The migrated browser source still reads Next.js  values, while Vite only replaces  by default.
- Correction: Vite now exposes only  environment values plus the current  as a compile-time browser object; test mode keeps Node's real  available.
- Verification: Reloading the Edge preview rendered the toolbar, drawing rail, empty chart, and watchlist. No new console errors appeared after the correction; the two captured errors predated the reload.
- Status: Resolved.
## 2026-12-09 - Error-log shell quoting removed inline code spans

- Area: append-only error log.
- Symptom: The preceding Vite preview entry lost its inline code identifiers during a PowerShell-to-WSL heredoc write.
- Cause: Backticks were interpreted before the quoted heredoc reached Bash.
- Correction: Appended this correction with the affected identifiers written as plain text.
- Verification: Edge reported ReferenceError: process is not defined at frontend/src/services/api/client.ts. Vite now substitutes process.env with NEXT_PUBLIC_ values and NODE_ENV outside test mode. After reload, the terminal rendered and no new console errors were recorded; earlier console entries were from before the fix.
- Status: Corrected and resolved.## 2026-12-09 - Vite preview error details restored

- Area: frontend-only browser preview.
- Symptom: Edge loaded the document but rendered no terminal controls. Its console reported ReferenceError: process is not defined at frontend/src/services/api/client.ts.
- Cause: Migrated client code reads Next.js process.env values, while Vite does not replace those references in a browser build by default.
- Correction: Vite now supplies a compile-time object containing only NEXT_PUBLIC_ values and NODE_ENV. In development without an explicit API base, NEXT_PUBLIC_DEV_API_PROXY keeps API requests on the Vite origin, where no backend handler is installed.
- Verification: Reloading Edge rendered the terminal toolbar, drawing rail, empty chart, and watchlist. Console entries after the fix contained no new errors; the captured process errors were recorded before the successful reload.
- Status: Resolved.## 2026-12-09 - Frontend test-file count explicitly corrected

- Area: frontend test inventory.
- Symptom: An earlier entry described 468 files in frontend/tests as 468 test files.
- Cause: The count included support code, documentation, fixtures, and other non-test files.
- Correction: The 468 value is the total directory file count: 329 .test files, 39 .spec files, and 100 support/documentation/fixture files. The Vite config does not include frontend/tests.
- Verification: Recounted the files by type.
- Status: Corrected.

## 2026-12-09 - Binance preview candles were filtered before rendering

- Area: Vite-only ETHUSDT chart preview.
- Symptom: Edge confirmed 100 Binance ETHUSDT 15m candles had loaded, but the chart and both axes remained blank.
- Cause: The Vite shell intentionally leaves workspaceReady false. DesktopTerminal renders ChartLayoutWorkspace and its ChartPaneRuntime; usePaneMarketData filtered all candle series while workspaceReady was false. An earlier preview exception was attached to an unused ChartArea path.
- Correction: Added a display-only exception in the mounted pane data path for the explicit Vite preview URL, BINANCE:ETHUSDT, 15m, and a nonempty real candle series. The preview does not set workspaceReady or start backend/auth bootstrap. Removed the unused ChartArea exception.
- Verification: The frontend production build passed. Edge showed 100 Binance candles, OHLC values, a live price marker, price-axis labels, and time-axis labels.
- Status: Resolved.


## 2026-12-09 - Imported X chart workspace exceeds the new source line cap

- Area: repository guardrails.
- Symptom: npm run guardrails reports ChartLayoutWorkspace.tsx at 807 lines, above the configured 800-line hard limit.
- Cause: The owner-authored X source file is already 807 lines; the new project's generic source cap is lower than that inherited file.
- Correction: Kept the preview display gate concise so the file remains at the X baseline line count. Did not weaken the guardrail or remove owner-authored chart logic.
- Verification: npm run build passed; npm run test:guardrails passed 19/19. The scanner continues to report this single inherited line-hard error.
- Status: Open; reconcile the inherited file with the new size rule in a later refactor.

## 2026-12-09 - Imported X files trigger whitespace-check warnings

- Area: repository packaging and staged-diff review.
- Symptom: The staged whitespace check reports extra blank lines at EOF in inherited X source and test files. The CRLF-aware check also reports one CRLF line in an imported test helper.
- Cause: The imported X tree preserves source line endings and trailing blank lines.
- Correction: Kept inherited files unchanged to preserve the owner-reviewed source. Removed trailing Markdown hard-break spaces from the two new project date lines.
- Verification: The remaining findings are formatting-only warnings in imported files; no behavior or source logic was changed to silence them.
- Status: Open for a later source-formatting decision.


## 2026-12-11 - Scoped npm tarballs encountered TLS resets

- Area: Ubuntu npm dependency installation.
- Symptom: Fetches for tarball URLs containing @ encountered TLS resets.
- Cause: The exact network cause was not established.
- Correction: Used official URLs with %40 encoding and verified cached tarballs against the lockfile SHA-512 integrity values. The lockfile URLs were not changed.
- Verification: Ubuntu Node.js 24.15 and npm dependencies became available for the recorded builds and tests.
- Status: Installation completed; the underlying network cause remains unconfirmed.

## 2026-12-11 - Chart workspace line-cap finding resolved

- Area: repository guardrails.
- Symptom: The earlier scan reported the chart workspace over the 800-line limit.
- Cause: The inherited workspace exceeded the configured source-size cap.
- Correction: The workspace was reduced to 761 lines.
- Verification: The later guardrail scan reported 0 errors and 1 warning; 19 guardrail tests passed.
- Status: Resolved for the recorded scan.

## 2026-12-12 - Frontend verification

| Date | Area | Symptom | Cause | Correction or next action | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-12 | Inherited Node tests | 75 initial failures | Loader, compiler API, paths and retired dependencies | Correct test infrastructure and retain unavailable contracts separately | 1710 passed, 0 failed, 11 unavailable | Frontend resolved, retired integrations unavailable |
| 2026-12-12 | Time-axis grid | Vertical lines drifted away from ETHUSDT 15m labels | The custom grid used a separate 80px minimum bar step while the time axis chose calendar ticks | Keep the native vertical grid on time marks. Retire the independent renderer and replace its spacing tests with presentation regressions. Fix the test double type found by the standalone type check | Both new tests failed before the fix and pass now. Frontend build and standalone type check passed. In local browser captures, all 66 complete labels after loading, dragging, zooming and resizing were within 1px of their grid line | Resolved |
| 2026-12-12 | Local dates and time labels | In UTC+8, day labels appeared at 08:00 and the Chinese intraday crosshair omitted the weekday and year | The scale ranked ticks in UTC, then formatted them in local time | Rank a temporary projection in the display zone and copy back only the weights. Use the weekday and ISO date observed in the signed-in Edge reference | Regression tests for midnight, partial updates, DST in both directions and the Chinese label passed. The isolated chart showed Saturday 2026-12-12 at 00:00 | Resolved |
| 2026-12-12 | Time-zone changes | The first menu test missed the UTC row. After correcting the click the chart jumped about 28 bars when switching zones | The settings adapter reapplied the saved right margin on every refresh | Refresh cached marks without remounting the chart. Only write the offset when the margin changes or the chart is new | The repeated-offset test failed before the fix. After zoom and pan, switching to UTC and back kept the exact logical range. All 103 complete labels in six final captures aligned within 1px | Resolved |
| 2026-12-12 | Repeated local hour | A New York 01:45 to 01:00 fall-back received half-hour weight instead of hour weight | Projected times were no longer increasing, and the original test used the same unordered reference | Split at the repeated clock time and compare against the preceding instant projected with the new offset | An independent hour-boundary assertion reproduced weight 22 instead of 30. Whole-hour, quarter-hour and incremental fall-back checks now pass with the frontend suite and build | Resolved |
| 2026-12-13 | Watchlist | A narrow title clipped list names, stale scroll offsets hid rows and disabled actions carried status text or custom gray values | Fixed sizing, virtual range clamping and quote subscriptions. Applied chart menu tokens and native disabling | Edge title check and watchlist regressions passed | Resolved for tested sizes |
| 2026-12-13 | Alerts | Clock and plus overlapped, the empty log had a small bell and the panel was 1px wide of the reference | Separated the clock paths, matched measured log dimensions and restored the right divider | Empty-state tests passed. Edge confirmed the clock. The reference log capture timed out after tab recovery | Log silhouette comparison pending |
| 2026-12-13 | Alert lifecycle | Repeat triggers could appear twice and log clearing could affect alerts | Reconciled snapshots with history and persisted the log clear independently | Lifecycle, clear and row tests passed | Resolved |
| 2026-12-13 | Drawing transfer | Stale edits or a failed registry write could lose drawings or consume undo history | Validate the registry and revisions before writes. Keep the command on failure | Transfer and history regressions passed | Resolved in local mode |
| 2026-12-13 | Chart axes | Tick emphasis and text margins differed between axis positions. Rounded prices could repeat | Use precision-aware steps, mirrored padding and date weights | Axis tests passed and right-side labels checked in Edge | Left-side visual review pending |
| 2026-12-13 | Checks | Stale source assertions targeted old menu files, dependencies and browser-language handling. A legacy name and oversized dialog triggered guardrails | Checked current behavior, updated assertions, removed old branding and split form controls | Frontend tests passed, guardrail scan returned zero errors | Resolved |
| 2026-12-13 | Drawing clipboard | A failed write exposed stale system data because each control had a separate buffer | Share one page buffer, prefer pending drawings and report rejected writes | Regression tests cover pending, rejected, external and successful copies | Resolved |
| 2026-12-13 | Alert log export | Formula-like values could be interpreted as spreadsheet expressions | Encode risky prefixes as text before quoting CSV fields | Formula and delimiter regression checks | Resolved |
| 2026-12-13 | Chart paste | A copied scope could retain the source pane after a reload | Rebind the scope to the destination and regenerate drawing and group identifiers | Encoded round-trip membership check | Resolved |
| 2026-12-13 | Watchlist | Section action names and symbol removal hints were fixed in English | Resolve each row from the active language | Six-locale label and placeholder coverage | Resolved |
| 2026-12-16 | Chart settings | The architecture test rejected disabled buy/sell rows | It expected unsupported options to disappear | Check that both settings rows stay visible and disabled. Retain the feature gate on the chart buttons. | The architecture test and dialog interaction tests passed | Resolved |
| 2026-12-16 | Price scale | Enabling the ratio lock compressed candles and unlocking left the axis in manual mode | The dialog used a fixed initial ratio and never released the manual range | Capture the visible price span per bar and restore automatic scaling on release | The dialog test captured 0.5 for 25 price units over 50 bars. Browser checks covered locking, zooming and unlocking. | Resolved |
| 2026-12-16 | Chart time zones | Settings offered only six choices and opened below the field | A short local list diverged from the chart catalog | Use a shared city catalog with date-specific offsets, center the current choice and prefer the side with more room. Preserve compatibility storage in the existing state hook and the shared overlay class. | Edge showed the full Hong Kong caption in the 150px field and the open list. Component tests covered 99 choices, seasonal offsets, cancel and apply. | Resolved for tested viewport |
| 2026-12-16 | Guardrail scope | Directory exemptions skipped logic and a modified global stylesheet exceeded 800 lines | Classify static language data, scan duplication across directories, and split styles in cascade order | Regression tests, frontend build and scoped CSS tests passed | Resolved for the isolated tree |
| 2026-12-16 | Graph integrity | A working snapshot predated HEAD. Initial cache startup failed and unfiltered node counts included auxiliary projects | Isolate the runtime cache, filter counts by project and compare embedded source hashes | A pre-rebuild scan rejected stale files. The rebuilt snapshot passed | Original overwrite source unknown |
| 2026-12-16 | Inherited test execution | Historical logs reported only one Vitest file. Retired targets still account for 11 skipped tests | Run both suites in CI and verify skipped Node events against the retired inventory | 27 Vitest and 328 Node files, 11 documented skips. A new skip failed a negative control | Runner coverage corrected |
| 2026-12-16 | Edge review | BrowserYDJ pointer actions returned transport_error in two independent Edge sessions | Rechecked the page after restarting the session. Cause unconfirmed | Captures showed real candles and sidebar states. Further pointer checks stopped | Partial verification |
| 2026-12-16 | Frontend extraction | Module splits left type errors and an incomplete history diagnostic | Restored imports, types and diagnostic detail and refreshed the source index | Production build, 157 Vitest passes and 1,722 Node passes with 11 retired skips | File and function warnings remain |
| 2026-12-16 | Public spot acceptance | Four reference cases failed before and after the structural refactor. Direct test reuse also failed the archive comparison | Separate history limits, preserve platform turnover, exclude Reality tokens from ranking and version cached entries. Add independent boundary and integration cases | Five old and five new cases passed offline. Archive comparison covered 52 new paths | No live API verification |
| 2026-12-16 | Watchlist and preview checks | Watchlist edits invalidated a legacy file hash and four oversized functions. Private preview tests also entered the product scan | Separate state, layout writes, view hooks and UI. Remove the obsolete registration and check Git ownership of private files | Build and both frontend suites passed on the isolated change. Archive and graph checks repeated | No new exemptions |
| 2026-12-16 | Watchlist review | An extraction dropped the section key prefix and literal preview names could be mistaken for glob patterns | Restore the prefix and derive duplicate scan targets only from included paths | Section keys retain their namespace. A private filename with spaces and brackets was excluded and tracked siblings remain in scope | Resolved |
| 2026-12-16 | Concurrent watchlist features | Three default-list assertions failed in the parallel worktree before and after refactoring. The expected single read-only symbol differs from the in-progress list | Preserve the feature changes separately. Recheck the parallel owner’s updated feature tests | Reproduced on the original working files. All three passed on the isolated repair and after the parallel owner aligned their feature tests | Resolved in the integration check |
| 2026-12-16 | Watchlist typography | The architecture test asserted the old Segoe UI-first font stack after the owner asked for TradingView parity | The global `--font-sans` token was changed to TradingView's `-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif`, but the reference typography test still pinned the previous stack | Updated the assertion to the TradingView stack. Same change replaced four watchlist icons with TradingView's own SVG paths (settings, details indicators, list-title caret, column sort arrow) | Watchlist Vitest suite (47 tests), inherited watchlist node tests (46 tests) and the production build passed. The 1422 preview showed the TradingView stack and the 28x28, 16x8 and 18x18 icons | Resolved |
| 2026-12-17 | Object tree sorting | Dragged rows overlapped and empty groups disappeared | Rows were transformed in place and folders were inferred only from members | Use a separate drag preview, explicit folder metadata and undoable layer changes | Pointer tests cover both directions, Shift selection, cancellation, nested extraction, undo, redo and reload. Browser checks confirmed layer ordering and retention of both folders | Resolved |
| 2026-12-17 | Gate history and ranking | Two minute bars became one point in 1970 and 30 complete days produced zero turnover | Gate sends epoch seconds. Normalize by venue, reject duplicate opens, exclude the history cursor and invalidate ranking version 2 | Two live public BTC_USDT pages contained 100 bars each and a 60-second seam. A 30-day fixture totals 3000 | Fixed in the frontend data path |
| 2026-12-17 | Polling and discovery | A successful ticker masked failed candles and a partial catalog never recovered | Track ticker and candle outcomes independently, retry failed catalogs and aggregate missing intervals at the venue boundary | Regression tests cover failure followed by recovery, concurrent discovery and Gate/Bitget bars | Fixed |
| 2026-12-17 | Validation | An isolated build lacked the Gate selector label and two Vitest workers timed out on the mounted volume | Align the toolbar venue mapping and use a memory-backed verification tree with matching root and frontend lockfiles | Repeat the complete build and test scripts, excluding no tests | Verified in isolation |
| 2026-12-17 | Binance feed status | A successful bulk quote reset a chart failure to connected | Separate quote and kline transport state, report missing fallback streams individually and wait for candle delivery to clear the warning | A failing service test reproduced the status overwrite. Recovery and unsubscribe now pass for derived two-minute candles | Fixed |
| 2026-12-17 | Vite runtime | Reload discarded active alerts and left the simulator mark empty. A different instrument could fill a pending order | Hydrate local alerts, create the queue per mount and scope simulator processing to the marked instrument | Strict Mode terminal tests cover a single crossing through reload. Simulator fixtures exercise pending fills, take profit, stop loss and snapshots | Fixed for local use |
| 2026-12-17 | Public requests | Production preview missed the development route and the size check happened after buffering | Share a bounded upstream reader and the public request policy across adapters | Both Vite servers returned 200 for Gate BTC_USDT bars, 400 for an invalid path and 405 for POST | Fixed |
| 2026-12-17 | Type and regression checks | Two unsafe fixture casts, missing jsdom types, an untyped SDK boundary and two moved UI assertions were exposed | Use real event shapes and separate strict client and test projects. Keep the unavailable admin implementation throwing. Check labels and menu layout in their owning modules | Both projects and inherited tests pass. Browser and operational runner cases remain separate | Fixed |
| 2026-12-17 | Guardrails | Target registrations concealed large files and local tooling was outside the size scan | Remove target exceptions, count first-party scripts and pin upstream byte identity | Local rule fixtures cover stale, changed, extra and oversized sources | Fixed |
| 2026-12-17 | Watchlist and charts | Advanced rows used the wrong previous close, unavailable tabs accepted clicks and undo could affect the wrong pane | Use the explicit previous close or the contiguous completed daily bar, disable unsupported tabs and bind history and cursor state to chart slots | Exercise source selection, disabled tab behavior and history after a pane switch | Regression coverage added |
| 2026-12-17 | Test discovery | Two new source suites registered with the inherited runner inside the Vitest tree | Use the source runner for both suites | Include both in the full frontend run | Corrected |
| 2026-12-17 | Viewport undo | A pan could be committed to another pane during the 140 ms settling delay | Bind pending operations to the initiating layout, pane and symbol at input start | Both immediate and delayed undo tests failed before the fix and now pass with isolated undo and redo | Fixed |
| 2026-12-17 | Trade UI | Position exits were clickable without a usable matching mark. Two initial component splits duplicated archive logic | Align controls with simulator eligibility, share broker actions and separate price previews from commands | Simulated half and full exits, order confirmation fixtures and private comparison passed | Fixed |
| 2026-12-17 | Drawing refactor | The shape test read the former parent, volume projection omitted metadata and the plugin facade lost its XY export | Restore type and metadata contracts and check width and capability gating in the new shape component | Drawing tests, strict TypeScript and exact candidate comparison passed | Fixed |
| 2026-12-17 | Preview data sources | Test and enable controls were exposed without a custom source transport | Disable requests and chart activation without a session, preserve editing and deletion, invalidate stale responses on session changes | Use isolated component checks with a mocked transport | Local preview only |
| 2026-12-17 | Drawing lifecycle | Passing a class method through the redraw ref lost its receiver and blanked the chart | Bind all public render callbacks to their loop | Reproduced in Edge and a failing detached callback test, then verified both after repair | Fixed |
| 2026-12-17 | Time navigation | The inherited one-year browser check named a timeframe switch, asserted a retired style and referenced an obsolete test service | Use the dedicated Vite chart origin and verify the selected 15m interval and active range | Edge retained 15m after selecting 1Y. The inherited runner was not used | Updated |
| 2026-12-17 | Preview backend | The indicator picker contacted an implicit port 8080 on loopback and ignored an explicit API base | Remove the guessed port and require a configured browser backend for JSON and guest startup | Both preview modes and an explicit port failed before the fix and passed after it | Corrected |
| 2026-12-17 | Error messages | Two expectations still prescribed a retired Go service and a Rust gateway | Assert service-neutral connectivity and timeout guidance plus retained diagnostics | Run the inherited UI suite with the API resolution regressions | Updated |
| 2026-12-17 | Indicator browser | The initial dialog combined the sidebar, results and frame and exceeded the archive similarity limit | Separate catalog results and section rendering from the modal frame and sidebar | Recheck the private comparison, request cleanup, template selection and focus restoration | Refactored |
| 2026-12-17 | Indicator settings | Saving after a failed definition lookup erased stored inputs and styles | Bind the response to its owner, block reset and save while unavailable and allow dismissal | The failure reproduced before the fix. All five transaction, search and template checks now pass | Fixed |
| 2026-12-17 | Browser type coverage | Moving the trendline transaction scenario left its helper in a different module and the former test project missed the unresolved name | Keep the transaction helper with its caller and share the cursor helper. Include browser and operational TypeScript in the test program | Reproduced TS2304 with the expanded typecheck before repair | Corrected |
| 2026-12-17 | Chart extraction | The typecheck caught two misplaced indicator imports and an overly broad replay cutoff | Use the viewport service, chart visual profile and the original runtime cutoff type | Both TypeScript programs pass | Corrected |
| 2026-12-17 | Pane architecture | Two checks inspected the old single-file hook after instance extraction | Assert setup and cleanup subscriptions in their owning modules and verify the hook invokes all lifecycle stages | Focused pane tests reproduced both failures before correction | Updated |
| 2026-12-17 | Drawing extraction | Session bindings lost the visible drawing set, a hit test import and nullable transform state during extraction | Restore the inputs and narrow the template action contract | App and test typechecks pass | Corrected |
| 2026-12-17 | Text drawing callback | Two tests inspected the previous inline pointer handler after extraction | Check the live ref across module boundaries and dispatch pointer events through the mounted hook | See the hook regression and listener cleanup checks | Updated |
| 2026-12-17 | Alert controls | Initial extraction missed the tab, toolbar and entry imports | Restore the panel composition and group tests by control, filter, history and export behavior | Run both alert component and model suites | Corrected |
| 2026-12-17 | Offline backend sockets | A standalone preview resolved MT5 and replay streams to the Vite origin and a prepared replay replaced the previous snapshot before failing | Require an explicit backend before constructing the socket or changing the replay snapshot | API resolution, MT5 provider and prepared replay regressions | Corrected |
| 2026-12-17 | Broker controls | Grouped input rounded broker prices, stale dialogs retained reviews and delayed exit confirmations could address a replaced ticket | Preserve editable numbers, revalidate against current rows and scope confirmations to the selected account and ticket incarnation | Isolated component tests with mocked command atoms and no broker connection | Corrected |
| 2026-12-17 | Dialog boundary | A local test resolver named confirm matched the native browser dialog prohibition | Share an explicitly named exit resolver, keep the prohibition intact and test rejection | Run the native dialog and position tests | Corrected |
| 2026-12-17 | Toolbar extraction | An incomplete timeframe item contract dropped the close callback and the layout selector narrowed the locale and nullable current ID | Restore dropdown and layout types, separate layout actions and copy three preferences without removing earlier data | Verify preference migration, local save behavior and favorite links | Corrected |
| 2026-12-17 | Interval controls | Five old assertions still expected menu content, toggle wiring and dialog geometry inside the selector | Verify parent wiring and each owning component, mount the actual menu and test keyboard favorite, unsupported rows, selection, collapse and custom opening | Focused toolbar and layout checks pass | Updated |
| 2026-12-17 | Preference quota | A failed copy preserved the original value but autosave read the new, missing key | Reuse the readable original key when the copy fails | An atom subscription reproduced the false default and now retains the enabled value | Corrected |
| 2026-12-17 | Production startup | Optional panels and push SDKs loaded on startup and a single asset exceeded the Vite warning threshold | Defer infrequent UI, gate SDK loading and group the static import graph | Build the actual production graph and test dialog lifecycle plus SDK initialization and retry | Updated |
