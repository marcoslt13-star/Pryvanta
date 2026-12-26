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

## Protecting the local files

`.env`, `.env.admin.local` and `.local-data/` exist only on this machine. Git
ignores them, so it cannot bring them back.

| Lost | Consequence |
|---|---|
| `.env`: `ENCRYPTION_KEY` | Data encrypted with that key can become unrecoverable: a newly generated key cannot read it. This covers stored AI provider keys; emergency-access credentials; the per-user automatic backup key; the Web Push and OIDC signing keys; bank-sync credentials, including SimpleFIN; the email-receipt mailbox password and OAuth token; the Google Places key; the S3 credentials for off-site backups; and shared-expense invitation tokens. |
| `.env`: `JWT_SECRET` | Sessions end, trusted devices are forgotten and two-factor (TOTP) codes stop working. |
| `.env.admin.local` | A newly generated owner password does not match the existing volume, so `migrate` cannot connect. The data is still in the volume. |
| `.local-data/` | The attachments and backups the backend wrote to disk are gone. |

[`.env.example`](../.env.example) explains both keys, although its list of what
`ENCRYPTION_KEY` protects is shorter than the one above.

`git clean -fdx` deletes all of these: `-x` includes ignored files. Preview with
`git clean -ndx` first.

**`git clean -fd` is not safe either.** It keeps ignored files, but it deletes
new files that Git does not track yet, including uncommitted work. Do not use it
as routine maintenance. If you do need it, preview with `git clean -nd` first.

### Keeping a copy

After the first `up`, and after any edit to these files, store a copy of `.env`
and `.env.admin.local` outside the repository, in a password manager (as
attachments or a secure note) or on an encrypted disk. Never commit them, and
never paste their values into an issue, a chat or a document.

For an encrypted disk, set `PRYVANTA_SECRETS_DIR` to a directory on it that
only you can read, then run from the repository root:

```bash
cp -p .env .env.admin.local "${PRYVANTA_SECRETS_DIR:?set it first}/"
```

`.local-data/` holds financial data and is not covered by that command. To copy
it to the same encrypted disk, stop the backend and run:

```bash
mkdir -p "${PRYVANTA_SECRETS_DIR:?set it first}/local-data"
```

```bash
cp -pR .local-data/. "${PRYVANTA_SECRETS_DIR:?set it first}/local-data/"
```

This is not a database backup: it does not include what is stored in the
`pryvanta_local_pgdata` volume, which [Database backups](#database-backups)
covers. A repeated copy overwrites files with the same
name and keeps those already deleted from `.local-data/`.

### Restoring the configuration files

Stop the backend, then restore both files **before** running `up` or `setup`,
which generate new secrets when a file is missing. If new files were already
generated, the saved copies replace them. From the repository root:

```bash
cp -p "${PRYVANTA_SECRETS_DIR:?set it first}/.env" "${PRYVANTA_SECRETS_DIR}/.env.admin.local" .
```

```bash
chmod 600 .env .env.admin.local
```

**Warning: do not use the application with a temporary `ENCRYPTION_KEY`.** While
a regenerated key is in place, any newly saved encrypted data belongs to that new
key. Restoring the old key afterwards does not make that data readable. Until the
configuration is consistent again, do not start the backend or use the
application, and do not save new encrypted data.

If `migrate` ran while a regenerated `.env` was in place, it changed the password
of the `pryvanta_app` role in the database to the new one. The restored `.env`
then holds a password the database no longer accepts. With the backend still
stopped, start the database and run `migrate` again to set the role's password
from the restored file (it also applies any pending migration):

```bash
scripts/local-env.sh up
```

```bash
scripts/local-env.sh migrate
```

Start the backend only after `migrate` has finished without an error.

Do not remove the database volume because a file is missing: that destroys the
data the saved files would open. `frontend/.env.local` holds no secrets, and
`up` recreates it.

### Restoring the local data

This is separate from the configuration files, which the commands below do not
touch. With the backend stopped, from the repository root:

```bash
mkdir -p .local-data
```

```bash
cp -pR "${PRYVANTA_SECRETS_DIR:?set it first}/local-data/." .local-data/
```

Files with the same name are overwritten; other files already in `.local-data/`
are kept.

## Daily use

```bash
scripts/local-env.sh start
```

This starts the development database, then the backend and the frontend in the
same terminal, each line marked `[backend]` or `[frontend]`. Ctrl+C stops both
and leaves the database running; if one of them stops by itself, the other is
stopped too. It refuses to start when Docker is not running or when port 3000 or
3001 is already in use. It does not install dependencies or run migrations.

To keep the two logs in separate terminals, run these instead:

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

**Stop the backend (Ctrl+C) before running `migrate`.** The build deletes
`backend/dist/`, which a running `scripts/local-env.sh backend` (`start:dev`)
is using.

```bash
scripts/local-env.sh migrate
```

Start the backend again only after the whole `migrate` command has ended without
an error (exit status 0). `Applied N migration(s) successfully` and `Database is
up to date; no pending migrations` do not confirm that: the runtime role's
permissions and the required database functions are handled after those
messages, and can still fail. If the command fails, leave the backend stopped,
fix the cause (see [database-migrations.md](database-migrations.md)) and run
`migrate` again.

```bash
scripts/local-env.sh backend
```

## Tests

Unit tests need no database. Direct `npm` commands use whatever Node.js the
shell has, so select the version in `.nvmrc` (24, the same as CI and the
Dockerfiles) with `nvm use` in each new terminal. For the backend, from the
repository root:

```bash
cd backend
```

```bash
nvm use
```

```bash
npm run test:changed
```

For the frontend, from the repository root:

```bash
cd frontend
```

```bash
nvm use
```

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

Pass a pattern to narrow the run. A bare `npm run test:integration` is refused
unless every `DATABASE_*` variable names the test server.

The database-backed suites verify the server before touching it and refuse the
development one however they are started. The rules are in
[backend/testing.md](backend/testing.md).

### Backend E2E tests

Do not run `npm run test:e2e` until its configuration and suites are fixed; it
is not part of local development:

- All five `backend/test/*.e2e-spec.ts` suites currently fail for known reasons,
  listed in [backend/testing.md](backend/testing.md#teste2e-spects-is-not-a-gate-and-all-five-suites-are-broken).
  CI does not run them.
- The `testRegex` in `backend/test/jest-e2e.json` also matches
  `backend/test/integration/*.spec.ts`, so the command can include the
  integration suites.
- The safety guard refuses the run, and any database connection, unless the
  `DATABASE_*` variables name the expected test server. When they do, the
  integration suites are selected and run too.

This is about the backend Jest config only, not the Playwright suite in `e2e/`.

## Database backups

These commands act only on the **local development** database, `pryvanta_dev` in
the container `pryvanta-postgres`. They take no host, URL or container name, and
refuse to run when Docker points at another machine. They do not back up or
restore a production server.

```bash
scripts/local-env.sh backup
```

The command asks for a passphrase twice (at least 12 characters) and works while
the application is running. Each backup is a directory named after the
environment, database, date and time, under `~/PryvantaBackups/` (set
`PRYVANTA_BACKUP_DIR` to use another place outside the repository):

| File | Holds |
|---|---|
| `database.dump.enc` | the database, `pg_dump` custom format, encrypted |
| `files.tar.gz.enc` | attachments and automatic backups from `.local-data/`, encrypted |
| `fingerprint.txt` | rows per table and the number of policies, indexes and functions |
| `manifest.txt` | environment, database, time and server version |
| `SHA256SUMS` | checksums of the files above |

The files are readable only by you and encrypted with AES-256 (`openssl enc`,
PBKDF2). `fingerprint.txt` and `manifest.txt` are not encrypted; they hold table
names and counts, no financial data.

**A lost passphrase means a lost backup.** Keep it in a password manager. The
backup does not include `.env` or `.env.admin.local`: without the
`ENCRYPTION_KEY` that was in use, the encrypted values in a restored database
cannot be read (see [Protecting the local files](#protecting-the-local-files)).

A backup on the same disk does not survive the disk. Copy the directory to an
external disk or another machine.

### Testing a restore

```bash
scripts/local-env.sh restore-test ~/PryvantaBackups/local_pryvanta_dev_YYYY-MM-DD_HHMMSS
```

This checks the checksums, restores into a temporary PostgreSQL server with no
network and its data in memory, compares it with `fingerprint.txt` and removes
the server. The development database is not touched.

### Restoring over the development database

There is deliberately no command for this: it destroys the current data. Run
`restore-test` on the backup first, then take a new backup of the current state,
stop the backend, and from the repository root set the backup to restore:

```bash
BACKUP=~/PryvantaBackups/local_pryvanta_dev_YYYY-MM-DD_HHMMSS
```

```bash
docker exec pryvanta-postgres dropdb -U pryvanta_owner pryvanta_dev
```

```bash
docker exec pryvanta-postgres createdb -U pryvanta_owner pryvanta_dev
```

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in "$BACKUP/database.dump.enc" | docker exec -i pryvanta-postgres pg_restore --exit-on-error -U pryvanta_owner -d pryvanta_dev
```

To restore the files as well (files with the same name are overwritten):

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in "$BACKUP/files.tar.gz.enc" | tar -C .local-data -xzf -
```

Then run `scripts/local-env.sh migrate` before starting the backend. On a new
machine or an empty volume, restore `.env` and `.env.admin.local`, run `up` and
`migrate`, and only then follow the steps above.

## Starting over

Removing the volume destroys the development database. If that is what you
want, stop the services first, then remove `pryvanta_local_pgdata` yourself. A
changed password in `.env.admin.local` has no effect on an existing volume.
