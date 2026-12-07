#!/usr/bin/env bash
# Always creates its own disposable container. Never accepts a database URL.
set -Eeuo pipefail
mode="${1:-empty}"
[[ "$mode" == empty || "$mode" == historical-fixture ]] || exit 2
name="dj-qa-${GITHUB_RUN_ID:-local}-$$"
image='supabase/postgres:15.8.1.085'
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker pull "$image"
docker run -d --name "$name" --network none \
  -e POSTGRES_PASSWORD=synthetic-local-only -e POSTGRES_DB=postgres \
  "$image" postgres -c cron.launch_active_jobs=off >/dev/null
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$name")" = 0
for _ in $(seq 1 120); do
  # pg_isready alone can catch the temporary initialization server, which is
  # stopped and restarted by the image entrypoint after bootstrap.
  if docker logs "$name" 2>&1 | grep 'PostgreSQL init process complete' >/dev/null && \
     docker exec "$name" pg_isready -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker logs "$name" 2>&1 | grep 'PostgreSQL init process complete' >/dev/null
docker exec "$name" pg_isready -U postgres -d postgres
psql=(docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres)
test "$("${psql[@]}" -Atc "show cron.launch_active_jobs")" = off
for file in supabase/migrations/*.sql; do
  if [[ "$mode" == historical-fixture && "$file" == *20260217183927_71b04fc7-0d8b-4064-9ae3-33f00ecbed1b.sql ]]; then
    echo 'Seeding one synthetic inventory record required by historical setval migration'
    "${psql[@]}" < scripts/qa/historical-fixture.sql
  fi
  echo "Applying $file"
  "${psql[@]}" < "$file" || { echo "Migration failed: $file" >&2; exit 1; }
done
echo 'All historical migrations applied. Checking invariants.'
"${psql[@]}" < scripts/qa/schema-checks.sql

