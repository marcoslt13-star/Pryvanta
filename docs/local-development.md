# Local development (macOS)

Backend and frontend run natively; only PostgreSQL 18 runs in Docker. All of it
is driven by `scripts/local-env.sh`. The full-container alternative remains
`docker-compose.dev.yml`; do not run both, they use the same ports.

## Requirements

Docker with Compose, nvm with Node.js 24 (`nvm install 24`, the version in
`.nvmrc`), `openssl`.

## Services

| Service | Where | Address | Database | Role |
|---|---|---|---|---|
| Frontend (Next.js) | host | `http://localhost:3000` | | |
| Backend (NestJS) | host | `127.0.0.1:3001` | `pryvanta_dev` | `pryvanta_app` |
| PostgreSQL | container `pryvanta-postgres` | `127.0.0.1:5432` | `pryvanta_dev` | owner `pryvanta_owner` |
| Test PostgreSQL | container `pryvanta-postgres-test` | `127.0.0.1:5433` | `pryvanta_test` | `pryvanta_test` |

Development data lives in the volume `pryvanta_local_pgdata`. The test database
lives in memory and is lost when its container stops.

The backend runs with `RLS_MODE=enforce`: it connects as `pryvanta_app`, which
is not a superuser and owns nothing. `pryvanta_owner` is used only to create
the role, the schema and the migrations.

## First run

```bash
scripts/local-env.sh install
```

```bash
scripts/local-env.sh up
```

```bash
scripts/local-env.sh migrate
```

`up` generates the credentials on first use, in files Git ignores: `.env`
(backend runtime), `.env.admin.local` (database owner) and
`frontend/.env.local`. Existing files are never overwritten.

## Daily use

```bash
scripts/local-env.sh up
```

```bash
scripts/local-env.sh backend
```

```bash
scripts/local-env.sh frontend
```

`backend` and `frontend` each hold a terminal; stop them with Ctrl+C. Stop the
databases, keeping the development data, with:

```bash
scripts/local-env.sh down
```

## Migrations

`scripts/local-env.sh migrate` builds the backend, provisions the runtime role,
loads `database/schema.sql` into an empty database and applies pending
migrations. Run it after pulling a change under `database/`. Starting the
application never does this.

## Tests

Unit tests need no database. From `backend/` or `frontend/`:

```bash
npm run test:changed
```

The full backend suite can also be run through the script, which selects
Node.js 24, sets `TZ=UTC` and resolves the temporary folder:

```bash
scripts/local-env.sh test-unit
```

Integration tests start the test database and run only against it:

```bash
scripts/local-env.sh test-integration
```

The E2E config needs the same server: start and mark it with
`scripts/local-env.sh test-db`, then set the variables the script sets.

Pass a pattern to narrow the run. A bare `npm run test:integration` is refused
unless every `DATABASE_*` variable names the test server.

The database-backed suites verify the server before touching it and refuse the
development one however they are started. The rules are in
`docs/backend/testing.md`.

## Starting over

Removing the volume destroys the development database. If that is what you
want, stop the services first, then remove `pryvanta_local_pgdata` yourself. A
changed password in `.env.admin.local` has no effect on an existing volume.
