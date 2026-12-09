#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  printf '%s\n' 'usage: marketx-dev.sh <start|stop|status>' >&2
  exit 2
fi

ACTION=$1
case "$ACTION" in
  start|stop|status) ;;
  *) printf '%s\n' 'unsupported action' >&2; exit 2 ;;
esac

SCRIPT_DIR=$(cd -- "$(dirname -- "$BASH_SOURCE")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/../../.." && pwd)
FRONTEND="$ROOT/frontend"
RUNTIME_BASE=${XDG_RUNTIME_DIR-}
if [[ -z "$RUNTIME_BASE" ]]; then RUNTIME_BASE=/tmp; fi
RUNTIME_DIR="$RUNTIME_BASE/marketx-agent-control"
PID_FILE="$RUNTIME_DIR/vite.pid"
TOKEN_FILE="$RUNTIME_DIR/session-token"
LOG_FILE="$RUNTIME_DIR/vite.log"
mkdir -p -- "$RUNTIME_DIR"
chmod 700 "$RUNTIME_DIR"

valid_token() {
  [[ "$1" =~ ^[0-9a-f]{32}$ ]]
}

is_managed_process() {
  local pid=$1
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ -r "/proc/$pid/cmdline" && -e "/proc/$pid/cwd" ]] || return 1

  local command_line working_directory process_group
  command_line=$(tr '\0' ' ' < "/proc/$pid/cmdline")
  working_directory=$(readlink -f -- "/proc/$pid/cwd")
  process_group=$(ps -o pgid= -p "$pid" | tr -d ' ')

  [[ "$working_directory" == "$FRONTEND" ]] &&
    [[ "$command_line" == *"npm run dev"* ]] &&
    [[ "$process_group" == "$pid" ]]
}

read_managed_pid() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid=$(<"$PID_FILE")
  is_managed_process "$pid" || return 1
  printf '%s\n' "$pid"
}

read_session_token() {
  [[ -f "$TOKEN_FILE" ]] || return 1
  local token
  token=$(<"$TOKEN_FILE")
  valid_token "$token" || return 1
  printf '%s\n' "$token"
}

clear_session_files() {
  rm -f -- "$PID_FILE" "$TOKEN_FILE"
}

case "$ACTION" in
  start)
    if pid=$(read_managed_pid); then
      if ! token=$(read_session_token); then
        printf '%s\n' 'managed Vite process has no valid agent session token; stop the fixed launcher before restarting' >&2
        exit 6
      fi
      printf '{"started":false,"running":true,"pid":%s,"sessionToken":"%s"}\n' "$pid" "$token"
      exit 0
    fi
    if [[ -f "$PID_FILE" ]]; then
      clear_session_files
    fi
    [[ -x "$FRONTEND/node_modules/.bin/vite" ]] || {
      printf '%s\n' 'frontend Vite CLI is not installed; install frontend dependencies first' >&2
      exit 3
    }

    session_token=$(< /proc/sys/kernel/random/uuid)
    session_token=${session_token//-/}
    valid_token "$session_token" || {
      printf '%s\n' 'could not create a valid agent session token' >&2
      exit 7
    }
    printf '%s\n' "$session_token" >"$TOKEN_FILE"
    chmod 600 "$TOKEN_FILE"

    (
      cd -- "$FRONTEND"
      exec setsid bash -c 'cd -- "$1/frontend" && exec npm run dev' marketx-vite "$ROOT"
    ) >"$LOG_FILE" 2>&1 </dev/null &
    pid=$!
    sleep 0.3
    if ! kill -0 "$pid" 2>/dev/null; then
      clear_session_files
      printf '%s\n' 'Vite development server exited during startup; see its fixed runtime log' >&2
      exit 4
    fi
    pgid=$(ps -o pgid= -p "$pid" | tr -d ' ')
    working_directory=$(readlink -f -- "/proc/$pid/cwd")
    command_line=$(tr '\0' ' ' <"/proc/$pid/cmdline")
    if [[ "$pgid" != "$pid" || "$working_directory" != "$FRONTEND" || "$command_line" != *"npm run dev"* ]]; then
      kill -TERM "$pid" 2>/dev/null || true
      clear_session_files
      printf '%s\n' 'could not establish the fixed Vite process identity safely' >&2
      exit 5
    fi
    printf '%s\n' "$pid" >"$PID_FILE"
    printf '{"started":true,"running":true,"pid":%s,"sessionToken":"%s"}\n' "$pid" "$session_token"
    ;;
  stop)
    if ! pid=$(read_managed_pid); then
      clear_session_files
      printf '{"stopped":false,"running":false}\n'
      exit 0
    fi
    kill -TERM -- "-$pid"
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      if ! kill -0 "$pid" 2>/dev/null; then
        clear_session_files
        printf '{"stopped":true,"running":false}\n'
        exit 0
      fi
      sleep 0.2
    done
    if is_managed_process "$pid"; then
      kill -KILL -- "-$pid"
    fi
    clear_session_files
    printf '{"stopped":true,"running":false,"forced":true}\n'
    ;;
  status)
    token=null
    if session_token=$(read_session_token); then
      token="\"$session_token\""
    fi
    if pid=$(read_managed_pid); then
      printf '{"running":true,"pid":%s,"sessionToken":%s}\n' "$pid" "$token"
    else
      printf '{"running":false,"sessionToken":%s}\n' "$token"
    fi
    ;;
esac
