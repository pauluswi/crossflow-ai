#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PORT=${PORT:-4173}
OPEN_BROWSER=1

if [ "${1:-}" = "--no-open" ]; then
  OPEN_BROWSER=0
fi

if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Node.js is required. Install Node.js 20 or newer and try again.' >&2
  exit 1
fi

cd "$ROOT_DIR"
node server.mjs &
SERVER_PID=$!

cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

URL="http://127.0.0.1:$PORT"
printf 'Starting CrossFlow AI at %s\n' "$URL"

READY=0
attempt=0
while [ "$attempt" -lt 40 ]; do
  if curl --silent --fail "$URL/api/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    printf '%s\n' 'The local server stopped before it became ready.' >&2
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep 0.25
done

if [ "$READY" -ne 1 ]; then
  printf 'The local server did not become ready. Check whether port %s is already in use.\n' "$PORT" >&2
  exit 1
fi

printf 'Demo is ready. Press Ctrl+C to stop it.\n'
if [ "$OPEN_BROWSER" -eq 1 ]; then
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
fi

wait "$SERVER_PID"
