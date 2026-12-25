/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- plain CommonJS, run by Node and Jest without a transform */
// Jest globalSetup for the database-backed configs: identify the server before
// any suite runs, and record which destination was verified for the workers.
const { Client } = require("pg");
const { verifyTestServer } = require("./db-target-guard");

module.exports = async () => {
  const { host, port, database, user } = await verifyTestServer(
    process.env,
    Client,
  );
  process.env.TEST_DATABASE_VERIFIED = JSON.stringify({
    host,
    port,
    database,
    user,
  });
};
