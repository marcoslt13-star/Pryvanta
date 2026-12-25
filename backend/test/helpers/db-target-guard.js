/* eslint-disable no-undef -- plain CommonJS, run by Node and Jest without a transform */
// The database-backed suites drop schemas, create and drop databases and reset
// role passwords. This decides which PostgreSQL they may do that to.
//
// Plain CommonJS on purpose: Jest's globalSetup, setupFiles and the npm
// `pretest:integration` script all load it without a transform.

/**
 * The only destination the suites accept, locally and in CI. Not 5432: that is
 * where a development server listens.
 */
const TEST_TARGET = {
  user: "pryvanta_test",
  database: "pryvanta_test",
  appUser: "pryvanta_test_app",
  port: 5433,
};

/**
 * Written on the server by whoever created it for tests (the CI workflow,
 * scripts/local-env.sh), as the comment on the `postgres` database. It is
 * server-side state: no client variable or `.env` file can supply it.
 */
const SERVER_MARK = "pryvanta:disposable-test-server";

const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1"];

/** Development roles. No test connection may use one, even on a test server. */
const FORBIDDEN_USERS = ["pryvanta_owner", "pryvanta_app"];

/**
 * A database a test may touch: a throwaway `*_test` one, the schema reference
 * `schema-constraints.ts` derives from it, or the `postgres` maintenance one.
 */
const TEST_DATABASE = /_test(_schema_ref)?$/;

const REQUIRED = [
  "DATABASE_HOST",
  "DATABASE_PORT",
  "DATABASE_NAME",
  "DATABASE_USER",
  "DATABASE_PASSWORD",
  "DATABASE_APP_USER",
];

function refuse(reason) {
  throw new Error(
    `Refusing to run database tests: ${reason}. These suites destroy data. ` +
      "Locally use scripts/local-env.sh test-integration " +
      "(docs/backend/testing.md).",
  );
}

/**
 * The destination the environment names, if it is an approved one. Every part
 * is required: a default filled in later, or a `.env` file read by
 * ConfigModule, can only supply what is missing.
 */
function approveDestination(env) {
  const missing = REQUIRED.filter((key) => !env[key]);
  if (missing.length > 0) refuse(`${missing.join(", ")} not set`);

  const host = env.DATABASE_HOST;
  const port = Number(env.DATABASE_PORT);
  const database = env.DATABASE_NAME;
  const user = env.DATABASE_USER;

  if (!LOOPBACK_HOSTS.includes(host)) refuse(`host "${host}" is not loopback`);
  const approved =
    user === TEST_TARGET.user &&
    database === TEST_TARGET.database &&
    port === TEST_TARGET.port;
  if (!approved) {
    refuse(
      `${user}@${host}:${port}/${database} is not an approved test destination`,
    );
  }
  if (env.DATABASE_APP_USER !== TEST_TARGET.appUser) {
    refuse(`DATABASE_APP_USER must be "${TEST_TARGET.appUser}"`);
  }
  return { host, port, database, user, password: env.DATABASE_PASSWORD };
}

/**
 * Judge what the server says about itself. The bootstrap role (oid 10) is the
 * POSTGRES_USER the cluster was initialised with: no client setting changes it,
 * so it tells a cluster created for tests from any other one.
 */
function assertTestServer(target, facts) {
  if (facts.mark !== SERVER_MARK) {
    refuse("the server does not carry the disposable test server mark");
  }
  if (facts.bootstrapRole !== target.user) {
    refuse(
      `the server was initialised by "${facts.bootstrapRole}", not by the ` +
        `test role "${target.user}"`,
    );
  }
  if (facts.currentUser !== target.user) {
    refuse(`connected as "${facts.currentUser}", not "${target.user}"`);
  }
  const others = facts.databases.filter(
    (name) => name !== "postgres" && !TEST_DATABASE.test(name),
  );
  if (others.length > 0) {
    refuse(`the server also holds non-test databases: ${others.join(", ")}`);
  }
}

/** Ask the server who it is. Read-only, over the maintenance database. */
async function verifyTestServer(env, Client) {
  const target = approveDestination(env);
  const client = new Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: "postgres",
    connectionTimeoutMillis: 10000,
  });
  try {
    await client.connect();
  } catch (error) {
    refuse(
      `cannot identify the server at ${target.host}:${target.port} ` +
        `(${error.code || error.message})`,
    );
  }
  try {
    await readAndAssert(client, target);
  } finally {
    await client.end();
  }
  return target;
}

/** Returns the database names, once the connected server is accepted. */
async function readAndAssert(client, target) {
  const { rows } = await client.query(
    `SELECT (SELECT rolname FROM pg_roles WHERE oid = 10) AS bootstrap,
            current_user AS me,
            (SELECT pg_catalog.shobj_description(oid, 'pg_database')
               FROM pg_database WHERE datname = 'postgres') AS mark,
            ARRAY(SELECT datname::text FROM pg_database
                   WHERE NOT datistemplate) AS databases`,
  );
  assertTestServer(target, {
    bootstrapRole: rows[0].bootstrap,
    currentUser: rows[0].me,
    mark: rows[0].mark,
    databases: rows[0].databases,
  });
  return rows[0].databases;
}

/** Why a connection may not be opened, or null. */
function connectionViolation(target, { host, port, database, user }) {
  if (host !== target.host || Number(port) !== target.port) {
    return `connection to ${host}:${port}, but the verified test server is ${target.host}:${target.port}`;
  }
  if (database !== "postgres" && !TEST_DATABASE.test(database ?? "")) {
    return `connection to non-test database "${database}"`;
  }
  if (FORBIDDEN_USERS.includes(user)) {
    return `connection as development role "${user}"`;
  }
  return null;
}

/**
 * Check every connection `pg` opens, so an option hardcoded in a suite or an
 * environment variable changed after the verification cannot redirect one.
 */
function guardConnections(pg, target) {
  const connect = pg.Client.prototype.connect;
  pg.Client.prototype.connect = function guardedConnect(callback) {
    const violation = connectionViolation(target, this);
    if (!violation) return connect.call(this, callback);
    const error = new Error(`Refusing database connection: ${violation}.`);
    if (callback) {
      process.nextTick(callback, error);
      return undefined;
    }
    return Promise.reject(error);
  };
}

module.exports = {
  SERVER_MARK,
  TEST_TARGET,
  approveDestination,
  assertTestServer,
  connectionViolation,
  guardConnections,
  readAndAssert,
  verifyTestServer,
};
