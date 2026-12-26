#!/usr/bin/env bash
# Local development environment: PostgreSQL in Docker, backend and frontend on
# the host. Usage and details: docs/local-development.md
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUNTIME_ENV="$ROOT/.env"
ADMIN_ENV="$ROOT/.env.admin.local"
FRONTEND_ENV="$ROOT/frontend/.env.local"
DATA_DIR="$ROOT/.local-data"

die() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

use_node() {
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  [ -s "$NVM_DIR/nvm.sh" ] || die "nvm not found in $NVM_DIR"
  set +u
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
  nvm use "$(cat "$ROOT/.nvmrc")" >/dev/null || die "run: nvm install $(cat "$ROOT/.nvmrc")"
  set -u
}

load_env() {
  local file
  for file in "$@"; do
    [ -f "$file" ] || die "$file is missing; run: scripts/local-env.sh setup"
    set -a
    # shellcheck disable=SC1090
    . "$file"
    set +a
  done
}

compose() {
  docker compose -f "$ROOT/docker-compose.local.yml" --env-file "$ADMIN_ENV" "$@"
}

secret() {
  openssl rand -hex 32
}

# Never overwrites: the database volume keeps the password it was created with.
setup() {
  command -v openssl >/dev/null || die "openssl not found"
  umask 077
  mkdir -p "$DATA_DIR/attachments" "$DATA_DIR/backups"

  if [ ! -f "$ADMIN_ENV" ]; then
    cat >"$ADMIN_ENV" <<EOF
# Database owner. Read by docker compose, db-init and db-migrate, never by the app.
DATABASE_USER=pryvanta_owner
DATABASE_PASSWORD=$(secret)
EOF
    printf 'created %s\n' "$ADMIN_ENV"
  fi

  if [ ! -f "$RUNTIME_ENV" ]; then
    cat >"$RUNTIME_ENV" <<EOF
# Backend runtime (local development). No owner credentials here.
NODE_ENV=development
HOST=127.0.0.1
PORT=3001
DATABASE_HOST=127.0.0.1
DATABASE_PORT=5432
DATABASE_NAME=pryvanta_dev
RLS_MODE=enforce
DATABASE_APP_USER=pryvanta_app
DATABASE_APP_PASSWORD=$(secret)
JWT_SECRET=$(secret)
ENCRYPTION_KEY=$(secret)
PUBLIC_APP_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3000
DISABLE_HTTPS_HEADERS=true
ATTACHMENT_CONTAINER_DIR="$DATA_DIR/attachments"
BACKUP_CONTAINER_DIR="$DATA_DIR/backups"
BACKUP_ALLOWED_ROOTS="$DATA_DIR/backups"
EOF
    printf 'created %s\n' "$RUNTIME_ENV"
  fi

  if [ ! -f "$FRONTEND_ENV" ]; then
    cat >"$FRONTEND_ENV" <<EOF
INTERNAL_API_URL=http://127.0.0.1:3001
PUBLIC_APP_URL=http://localhost:3000
DISABLE_HTTPS_HEADERS=true
EOF
    printf 'created %s\n' "$FRONTEND_ENV"
  fi
}

install() {
  use_node
  local dir
  for dir in . backend frontend e2e; do
    printf '== npm ci in %s\n' "$dir"
    (cd "$ROOT/$dir" && npm ci)
  done
}

up() {
  setup
  compose up -d --wait postgres
}

down() {
  compose --profile test down
}

# Explicit schema step: role and grants, schema.sql on an empty database, then
# pending migrations. Runs with owner credentials; the app never does this.
migrate() {
  use_node
  load_env "$RUNTIME_ENV" "$ADMIN_ENV"
  cd "$ROOT/backend"
  npm run build
  node dist/db-init.js
  node dist/db-migrate.js
}

backend() {
  use_node
  load_env "$RUNTIME_ENV"
  cd "$ROOT/backend"
  exec npm run start:dev
}

frontend() {
  use_node
  load_env "$FRONTEND_ENV"
  cd "$ROOT/frontend"
  exec npm run dev -- -H 127.0.0.1 -p 3000
}

APP_PIDS=""

require_free_port() {
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null ||
    die "port $1 is already in use; stop the other $2 first (Ctrl+C in its terminal)"
}

prefix() {
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    printf '[%s] %s\n' "$1" "$line"
  done
}

# Each application runs in its own process group, so this reaches npm and every
# process it started.
stop_apps() {
  local pid
  trap '' INT TERM HUP
  for pid in $APP_PIDS; do
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}

# The database, then backend and frontend in this terminal. Migrations and
# dependency installs stay explicit steps.
start() {
  command -v docker >/dev/null || die "docker not found"
  docker info >/dev/null 2>&1 || die "Docker is not running; open Docker Desktop"
  require_free_port 3001 backend
  require_free_port 3000 frontend
  up

  trap stop_apps EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM HUP
  set -m
  (backend 2>&1 | prefix backend) </dev/null &
  local backend_pid=$!
  APP_PIDS="$backend_pid"
  (frontend 2>&1 | prefix frontend) </dev/null &
  local frontend_pid=$!
  APP_PIDS="$backend_pid $frontend_pid"
  set +m

  printf 'open http://localhost:3000 once both are ready; Ctrl+C stops both\n'
  while kill -0 "$backend_pid" 2>/dev/null && kill -0 "$frontend_pid" 2>/dev/null; do
    sleep 1
  done
  die "backend or frontend stopped; see its lines above"
}

# The full backend suite the way CI runs it (UTC). macOS reaches its temp folder
# through a symlink (/var -> /private/var), so hand Jest the resolved one.
test_unit() {
  use_node
  cd "$ROOT/backend"
  TMPDIR="$(cd "${TMPDIR:-/tmp}" && pwd -P)" TZ=UTC npm run test:unit -- "$@"
}

# Start the disposable test server and mark it as one. The container name is
# fixed, so the mark cannot land on the development server.
test_db() {
  compose --profile test up -d --wait postgres-test
  docker exec pryvanta-postgres-test psql -U pryvanta_test -d pryvanta_test -q \
    -v ON_ERROR_STOP=1 \
    -c "COMMENT ON DATABASE postgres IS 'pryvanta:disposable-test-server'"
}

# The connection is pinned here, after nothing is sourced, so a variable in the
# caller's shell cannot point a schema-dropping suite at another database.
test_integration() {
  use_node
  test_db
  cd "$ROOT/backend"
  env -u DATABASE_APP_PASSWORD -u RLS_MODE \
    TZ=UTC \
    DATABASE_APP_USER=pryvanta_test_app \
    DATABASE_HOST=127.0.0.1 \
    DATABASE_PORT=5433 \
    DATABASE_NAME=pryvanta_test \
    DATABASE_USER=pryvanta_test \
    DATABASE_PASSWORD=pryvanta_test_password \
    npx jest --config ./test/jest-integration.json --runInBand "$@"
}

# Database backup and restore test. They only ever act on the development
# container of this compose project: no host, URL or container can be passed in.
DB_CONTAINER=pryvanta-postgres
DB_NAME=pryvanta_dev
DB_OWNER=pryvanta_owner
RESTORE_CONTAINER=pryvanta-restore-test
CLEANUP_DIR=""
CLEANUP_CONTAINER=""
SNAPSHOT_PID=""

cleanup() {
  [ -z "$SNAPSHOT_PID" ] || kill "$SNAPSHOT_PID" 2>/dev/null || true
  [ -z "$CLEANUP_CONTAINER" ] || docker rm -f "$CLEANUP_CONTAINER" >/dev/null 2>&1 || true
  [ -z "$CLEANUP_DIR" ] || rm -rf "$CLEANUP_DIR"
}

# A Docker context can point at a server. Refuse anything but this machine.
require_local_docker() {
  local endpoint
  endpoint="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}"
  case "$endpoint" in
    unix://*) ;;
    *) die "Docker points at '$endpoint', not at this machine" ;;
  esac
}

require_local_database() {
  require_local_docker
  local project
  project="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' \
    "$DB_CONTAINER" 2>/dev/null)" || die "$DB_CONTAINER is not running; run: scripts/local-env.sh up"
  [ "$project" = "pryvanta-local" ] || die "$DB_CONTAINER does not belong to the local project"
}

# Reads the passphrase from the terminal (or standard input), never from an argument.
read_passphrase() {
  local again
  printf 'Backup passphrase: ' >&2
  IFS= read -rs PASSPHRASE || die "no passphrase given"
  printf '\n' >&2
  [ "${1:-}" != "confirm" ] && return 0
  [ "${#PASSPHRASE}" -ge 12 ] || die "use at least 12 characters"
  printf 'Repeat it: ' >&2
  IFS= read -rs again || die "no passphrase given"
  printf '\n' >&2
  [ "$PASSPHRASE" = "$again" ] || die "the two passphrases differ"
}

crypt() {
  PRYVANTA_PASSPHRASE="$PASSPHRASE" openssl enc "$@" \
    -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:PRYVANTA_PASSPHRASE
}

# One line per table with its exact row count, then the number of policies,
# indexes and functions.
FINGERPRINT_SQL="SELECT format('%s.%s %s', table_schema, table_name,
    (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I',
      table_schema, table_name), false, true, '')))[1])
  FROM information_schema.tables
  WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
  ORDER BY 1;
SELECT 'policies ' || count(*) FROM pg_policies;
SELECT 'indexes ' || count(*) FROM pg_indexes WHERE schemaname = 'public';
SELECT 'functions ' || count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace;"

backup() {
  command -v openssl >/dev/null || die "openssl not found"
  require_local_database
  umask 077
  local dest="${PRYVANTA_BACKUP_DIR:-$HOME/PryvantaBackups}"
  mkdir -p "$dest"
  dest="$(cd "$dest" && pwd -P)"
  case "$dest/" in
    "$(cd "$ROOT" && pwd -P)"/*) die "keep backups outside the project directory" ;;
  esac
  chmod 700 "$dest"

  local name
  name="local_${DB_NAME}_$(date +%Y-%m-%d_%H%M%S)"
  [ ! -e "$dest/$name" ] || die "$dest/$name already exists"
  read_passphrase confirm

  trap cleanup EXIT
  CLEANUP_DIR="$dest/.$name.partial"
  mkdir "$CLEANUP_DIR"

  # One session holds a snapshot, so the row counts and the dump describe the
  # same instant even while the application is writing.
  local work="$CLEANUP_DIR" snapshot="" tries=0
  mkfifo "$work/session.in"
  docker exec -i "$DB_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U "$DB_OWNER" -d "$DB_NAME" \
    <"$work/session.in" >"$work/session.out" &
  SNAPSHOT_PID=$!
  exec 9>"$work/session.in"
  printf 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n' >&9
  while [ -z "$snapshot" ]; do
    tries=$((tries + 1))
    [ "$tries" -le 100 ] || die "could not open a database snapshot"
    sleep 0.1
    snapshot="$(head -n 1 "$work/session.out")"
  done

  docker exec "$DB_CONTAINER" pg_dump -U "$DB_OWNER" -d "$DB_NAME" -Fc --snapshot="$snapshot" |
    crypt -salt -out "$work/database.dump.enc"

  printf '%s\nCOMMIT;\n' "$FINGERPRINT_SQL" >&9
  exec 9>&-
  wait "$SNAPSHOT_PID"
  SNAPSHOT_PID=""
  tail -n +2 "$work/session.out" >"$work/fingerprint.txt"
  rm "$work/session.in" "$work/session.out"

  # Attachments and automatic backups the native backend keeps on disk.
  if [ -d "$DATA_DIR" ]; then
    local folders=() folder
    for folder in attachments backups; do
      [ -d "$DATA_DIR/$folder" ] && folders+=("$folder")
    done
    if [ "${#folders[@]}" -gt 0 ]; then
      tar -C "$DATA_DIR" -czf - "${folders[@]}" | crypt -salt -out "$work/files.tar.gz.enc"
    fi
  fi

  # The dump must decrypt and have a readable table of contents. pg_restore stops
  # reading after it, so the rest of the stream is drained.
  crypt -d -in "$work/database.dump.enc" |
    docker exec -i "$DB_CONTAINER" sh -c 'pg_restore --list >/dev/null && cat >/dev/null'

  {
    printf 'environment: local development (container %s)\n' "$DB_CONTAINER"
    printf 'database: %s\n' "$DB_NAME"
    printf 'created: %s\n' "$(date '+%Y-%m-%d %H:%M:%S %z')"
    printf 'server: %s\n' "$(docker exec "$DB_CONTAINER" postgres --version)"
  } >"$work/manifest.txt"
  (cd "$work" && shasum -a 256 -- * >SHA256SUMS)

  mv "$work" "$dest/$name"
  CLEANUP_DIR=""
  printf 'backup written to %s\n' "$dest/$name"
}

# Restores a backup into a throwaway server with no network and data in memory,
# then compares it with what was recorded when the backup was taken.
restore_test() {
  local dir="${1:-}"
  [ -n "$dir" ] && [ -f "$dir/database.dump.enc" ] || die "usage: scripts/local-env.sh restore-test <backup directory>"
  require_local_docker
  (cd "$dir" && shasum -a 256 -c SHA256SUMS >/dev/null) || die "checksum mismatch: the backup is damaged"
  read_passphrase

  local image
  image="$(awk '$1 == "image:" { print $2; exit }' "$ROOT/docker-compose.local.yml")"
  trap cleanup EXIT
  umask 077
  CLEANUP_DIR="$(mktemp -d)"
  docker run -d --name "$RESTORE_CONTAINER" --network none --tmpfs /var/lib/postgresql \
    -e POSTGRES_USER="$DB_OWNER" -e POSTGRES_PASSWORD="$(secret)" -e POSTGRES_DB=restore_test \
    "$image" >/dev/null || die "could not start $RESTORE_CONTAINER (already running?)"
  CLEANUP_CONTAINER="$RESTORE_CONTAINER"

  local tries=0
  until docker exec "$RESTORE_CONTAINER" pg_isready -q -h 127.0.0.1 -U "$DB_OWNER" -d restore_test; do
    tries=$((tries + 1))
    [ "$tries" -le 60 ] || die "the test server did not start"
    sleep 1
  done

  # Grants in the dump name the application role, which a new server lacks.
  docker exec "$RESTORE_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U "$DB_OWNER" -d restore_test \
    -c 'CREATE ROLE pryvanta_app NOLOGIN'
  crypt -d -in "$dir/database.dump.enc" 2>/dev/null |
    docker exec -i "$RESTORE_CONTAINER" pg_restore --exit-on-error -U "$DB_OWNER" -d restore_test ||
    die "restore failed: wrong passphrase or damaged dump"
  docker exec "$RESTORE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U "$DB_OWNER" -d restore_test \
    -c "$FINGERPRINT_SQL" >"$CLEANUP_DIR/restored.txt"

  diff "$dir/fingerprint.txt" "$CLEANUP_DIR/restored.txt" ||
    die "the restored database differs from the backup record"
  if [ -f "$dir/files.tar.gz.enc" ]; then
    crypt -d -in "$dir/files.tar.gz.enc" | { tar -tzf - >/dev/null && cat >/dev/null; } ||
      die "the files archive is unreadable"
  fi
  printf 'restore test passed: %s tables match\n' "$(grep -c '\.' "$CLEANUP_DIR/restored.txt")"
}

status() {
  compose --profile test ps
}

command="${1:-}"
[ "$#" -gt 0 ] && shift
case "$command" in
  start | setup | install | up | down | migrate | backend | frontend | status) "$command" ;;
  backup) backup ;;
  restore-test) restore_test "$@" ;;
  test-db) test_db ;;
  test-unit) test_unit "$@" ;;
  test-integration) test_integration "$@" ;;
  *) die "usage: scripts/local-env.sh start|setup|install|up|down|migrate|backend|frontend|status|backup|restore-test <dir>|test-db|test-unit|test-integration [pattern]" ;;
esac
