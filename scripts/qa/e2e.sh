#!/usr/bin/env bash
set -Eeuo pipefail
# This script must only run in a fresh network namespace with loopback enabled.
test "$(ip -o link show | wc -l)" -eq 1
ip link set lo up
export VITE_COMERCIAL_QA=true
export CI=true
export PLAYWRIGHT_BROWSERS_PATH=/home/runner/.cache/ms-playwright
./node_modules/.bin/vite --host 127.0.0.1 --port 4173 --strictPort > /tmp/dj-e2e-vite.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for _ in $(seq 1 100); do
  if curl --noproxy '*' -fsS http://127.0.0.1:4173/ >/dev/null; then break; fi
  sleep .2
done
curl --noproxy '*' -fsS http://127.0.0.1:4173/ >/dev/null
./node_modules/.bin/playwright test --config scripts/qa/playwright.config.ts
