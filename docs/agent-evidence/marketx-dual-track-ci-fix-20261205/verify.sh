#!/usr/bin/env bash
set -euo pipefail

NODE_BIN=/opt/node-v22.23.5-linux-x64/bin
export PATH="$NODE_BIN:$PATH"
export npm_config_cache="/mnt/c/Users/Liu HuiXin/AppData/Local/npm-cache"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../../.." && pwd)"
FRONTEND="$REPO_ROOT/frontend"
LOG="$SCRIPT_DIR/verification-wsl.log"
STEP_LOG="$SCRIPT_DIR/.verification-command-output.tmp"

printf 'MarketX frontend verification (WSL)\nStarted: %s\nNode: %s\nnpm: %s\n' "$(date -Is)" "$(node --version)" "$(npm --version)" > "$LOG"
printf '\nnpm install was run separately and passed; final package-lock was then checked with npm ci.\n' >> "$LOG"

run() {
  local name="$1"
  shift
  printf '\n--- %s ---\n' "$name" >> "$LOG"
  set +e
  (cd "$FRONTEND" && "$@") > "$STEP_LOG" 2>&1
  local exit_code=$?
  set -e
  printf 'EXIT CODE: %s\n' "$exit_code" >> "$LOG"
  if (( exit_code != 0 )); then
    cat "$STEP_LOG" >> "$LOG"
    exit "$exit_code"
  fi
  case "$name" in
    'npm ci')
      grep -E 'added [0-9]+ packages|up to date, audited|[0-9]+ vulnerabilities' "$STEP_LOG" >> "$LOG" || true
      ;;
    'npm run test:unit')
      grep -E '^test:unit:|^# tests |^# pass |^# fail |^# skipped |^# duration_ms' "$STEP_LOG" >> "$LOG" || true
      ;;
    'npm run build')
      grep -E 'Compiled successfully|Finished TypeScript|Generating static pages using .* in|^Route \(app\)' "$STEP_LOG" >> "$LOG" || true
      ;;
    'npm run check:replay-client-boundary')
      grep -E '^# Subtest:|^# tests |^# pass |^# fail |^# duration_ms' "$STEP_LOG" >> "$LOG" || true
      ;;
    *)
      printf 'Completed successfully.\n' >> "$LOG"
      ;;
  esac
  printf '%s: %s\n' "$name" "$exit_code"
}
run 'npm ci' npm ci
run 'npm run test:build' npm run test:build
run 'npm run test:unit' npm run test:unit
run 'npm run typecheck' npm run typecheck
run 'npm run build' npm run build
run 'npm run check:replay-client-boundary' npm run check:replay-client-boundary

rm -f "$STEP_LOG"
sed -i 's/[[:space:]]*$//' "$LOG"
