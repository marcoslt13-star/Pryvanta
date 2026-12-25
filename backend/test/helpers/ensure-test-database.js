/* eslint-disable @typescript-eslint/no-require-imports, no-undef -- plain CommonJS, run by Node and Jest without a transform */
// `pretest:integration`: create the throwaway database if it is missing, only
// on a server that identifies itself as a test one.
const { Client } = require("pg");
const { approveDestination, readAndAssert } = require("./db-target-guard");

async function main() {
  const target = approveDestination(process.env);
  const client = new Client({ ...target, database: "postgres" });
  await client.connect();
  try {
    const databases = await readAndAssert(client, target);
    if (!databases.includes(target.database)) {
      // The name is one of the approved constants, never free text.
      await client.query(`CREATE DATABASE ${target.database}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
