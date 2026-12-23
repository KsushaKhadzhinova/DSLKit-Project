#!/usr/bin/env bash
# Restore check for an encrypted Neon dump: decrypt, restore into a throwaway postgres, count tables.
# Usage: ci/restore-check.sh <age-private-key-file> <neon-YYYYMMDD.dump.age>
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <age-private-key-file> <dump.age>" >&2
  exit 2
fi
key="$1"
dump="$2"
for f in "$key" "$dump"; do
  [ -f "$f" ] || { echo "No such file: $f" >&2; exit 2; }
done
command -v age >/dev/null || { echo "age is not installed" >&2; exit 2; }
command -v docker >/dev/null || { echo "docker is not installed" >&2; exit 2; }

work="$(mktemp -d)"
name="restore-check-$$"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

age -d -i "$key" -o "$work/neon.dump" "$dump"
docker run -d --name "$name" -e POSTGRES_PASSWORD=check -e POSTGRES_DB=check -v "$work:/work:ro" postgres:17 >/dev/null

for _ in $(seq 1 30); do
  docker exec "$name" pg_isready -U postgres -d check >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$name" pg_isready -U postgres -d check >/dev/null

docker exec "$name" pg_restore --no-owner -U postgres -d check /work/neon.dump

tables="$(docker exec "$name" psql -U postgres -d check -Atc "select count(*) from information_schema.tables where table_schema = 'public'")"
echo "Tables in public: $tables"
docker exec "$name" psql -U postgres -d check -Atc "select relname || ': ' || n_live_tup from pg_stat_user_tables order by relname"
if [ "$tables" -lt 1 ]; then
  echo "Restore check FAILED: no tables" >&2
  exit 1
fi
echo "Restore check OK"
