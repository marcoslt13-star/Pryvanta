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

status() {
  compose --profile test ps
}

command="${1:-}"
[ "$#" -gt 0 ] && shift
case "$command" in
  setup | install | up | down | migrate | backend | frontend | status) "$command" ;;
  test-db) test_db ;;
  test-unit) test_unit "$@" ;;
  test-integration) test_integration "$@" ;;
  *) die "usage: scripts/local-env.sh setup|install|up|down|migrate|backend|frontend|status|test-db|test-unit|test-integration [pattern]" ;;
esac
