#!/usr/bin/env bash
set -euo pipefail

mkdir -p "$(dirname "${AUDIT_DB_PATH:-/app/data/countersign.db}")"

PIDS=()
cleanup() {
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait || true
}
trap cleanup SIGTERM SIGINT

node /app/packages/facilitator/dist/index.js &
PIDS+=($!)

node /app/packages/merchant-api/dist/index.js &
PIDS+=($!)

node /app/packages/agent-harness/dist/server.js &
PIDS+=($!)

for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${FACILITATOR_PORT:-4020}/state" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

cd /app/apps/web
exec /app/apps/web/node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
