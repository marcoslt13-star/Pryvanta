/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- plain CommonJS, run by Node and Jest without a transform */
// Jest setupFiles for the database-backed configs: runs in each suite's module
// registry, before the suite, so the `pg` it guards is the one the suite uses.
const pg = require("pg");
const { approveDestination, guardConnections } = require("./db-target-guard");

const verified = process.env.TEST_DATABASE_VERIFIED;
if (!verified) {
  throw new Error(
    "Refusing to run database tests: the server was not verified " +
      "(globalSetup did not run).",
  );
}
const target = JSON.parse(verified);
const current = approveDestination(process.env);
if (
  ["host", "port", "database", "user"].some((k) => current[k] !== target[k])
) {
  throw new Error(
    "Refusing to run database tests: the destination changed after it was verified.",
  );
}
guardConnections(pg, target);
