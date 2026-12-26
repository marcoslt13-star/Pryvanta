/**
 * The database-backed suites destroy data, so which server they accept is
 * pinned here (`test/helpers/db-target-guard.js`). No database needed: the
 * live half is `test/integration/test-database-guard.integration.spec.ts`.
 */

import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { findRepoRoot, requireRepoRoot } from "./repo-tree.util";

const REPO_ROOT = findRepoRoot(__dirname);
const describeTree = REPO_ROOT || process.env.CI ? describe : describe.skip;

type Env = Record<string, string>;
interface Target {
  host: string;
  port: number;
  database: string;
  user: string;
}
interface Guard {
  SERVER_MARK: string;
  TEST_TARGET: {
    user: string;
    database: string;
    appUser: string;
    port: number;
  };
  approveDestination(env: Env): Target;
  assertTestServer(
    target: Target,
    facts: {
      mark: string | null;
      bootstrapRole: string;
      currentUser: string;
      databases: string[];
    },
  ): void;
  connectionViolation(target: Target, to: Target): string | null;
  verifyTestServer(env: Env, client: unknown): Promise<Target>;
}

const guard = jest.requireActual<Guard>("../../test/helpers/db-target-guard");

const env = (
  user: string,
  database: string,
  port: number,
  host = "localhost",
): Env => ({
  DATABASE_HOST: host,
  DATABASE_PORT: String(port),
  DATABASE_NAME: database,
  DATABASE_USER: user,
  DATABASE_PASSWORD: "x",
  DATABASE_APP_USER: "pryvanta_test_app",
});

const LOCAL = env("pryvanta_test", "pryvanta_test", 5433, "127.0.0.1");
const CI = env("pryvanta_test", "pryvanta_test", 5433);

describe("test database guard: destination", () => {
  it.each([
    ["the local test database", LOCAL],
    ["the CI service", CI],
  ])("accepts %s", (_label, destination) => {
    expect(() => guard.approveDestination(destination)).not.toThrow();
  });

  it.each([
    ["development port with a _test name", { ...LOCAL, DATABASE_PORT: "5432" }],
    ["development database", { ...LOCAL, DATABASE_NAME: "pryvanta_dev" }],
    [
      "development database elsewhere",
      env("pryvanta_test", "pryvanta_dev", 6000, "::1"),
    ],
    ["development owner", env("pryvanta_owner", "pryvanta_test", 5433)],
    ["development app role", env("pryvanta_app", "pryvanta_test", 5433)],
    ["another _test name", { ...CI, DATABASE_NAME: "other_test" }],
    ["the legacy test names", env("pryvanta_test", "pryvanta_test", 5432)],
    ["another app role", { ...CI, DATABASE_APP_USER: "pryvanta_app" }],
    ["a remote host", { ...CI, DATABASE_HOST: "db.example.com" }],
  ])("rejects %s", (_label, destination) => {
    expect(() => guard.approveDestination(destination)).toThrow(/Refusing/);
  });

  it.each(Object.keys(LOCAL))("rejects a destination without %s", (key) => {
    expect(() => guard.approveDestination({ ...LOCAL, [key]: "" })).toThrow(
      `${key} not set`,
    );
  });
});

describe("test database guard: server identity", () => {
  const target = guard.approveDestination(CI);
  const facts = {
    mark: "pryvanta:disposable-test-server",
    bootstrapRole: "pryvanta_test",
    currentUser: "pryvanta_test",
    databases: ["postgres", "pryvanta_test", "pryvanta_test_schema_ref"],
  };

  it("accepts a cluster initialised for tests", () => {
    expect(() => guard.assertTestServer(target, facts)).not.toThrow();
  });

  it.each([
    ["no mark", { mark: null }],
    ["another mark", { mark: "default administrative connection database" }],
    ["another bootstrap role", { bootstrapRole: "pryvanta_owner" }],
    ["no bootstrap role", { bootstrapRole: "" }],
    ["another session user", { currentUser: "postgres" }],
    ["a development database", { databases: ["postgres", "pryvanta_dev"] }],
  ])("rejects %s", (_label, change) => {
    expect(() =>
      guard.assertTestServer(target, { ...facts, ...change }),
    ).toThrow(/Refusing/);
  });

  it("rejects a server it cannot identify", async () => {
    class Unreachable {
      connect = () => Promise.reject(new Error("ECONNREFUSED"));
    }
    await expect(guard.verifyTestServer(CI, Unreachable)).rejects.toThrow(
      "cannot identify the server",
    );
  });
});

describe("test database guard: each connection", () => {
  const target = guard.approveDestination(LOCAL);

  it("allows the verified server's test and maintenance databases", () => {
    for (const database of [
      "pryvanta_test",
      "pryvanta_migration_path_test",
      "pryvanta_test_schema_ref",
      "postgres",
    ]) {
      expect(
        guard.connectionViolation(target, { ...target, database }),
      ).toBeNull();
    }
  });

  it.each([
    ["another port", { port: 5432 }],
    ["another host", { host: "db.example.com" }],
    ["the development database", { database: "pryvanta_dev" }],
    ["a development role", { user: "pryvanta_owner" }],
  ])("refuses %s", (_label, change) => {
    expect(
      guard.connectionViolation(target, { ...target, ...change }),
    ).not.toBeNull();
  });
});

/**
 * The guard only holds if both database-backed configs run it, the two places
 * that create a test server agree with it, and no suite opens a connection
 * where it cannot see one.
 */
describeTree("test database guard: wiring", () => {
  const root = requireRepoRoot(REPO_ROOT);
  const read = (file: string) => readFileSync(join(root, file), "utf8");

  it.each(["jest-integration.json", "jest-e2e.json"])("%s runs it", (name) => {
    const config = JSON.parse(read(`backend/test/${name}`));
    expect(config.globalSetup).toBe(
      "<rootDir>/test/helpers/verify-test-server.js",
    );
    expect(config.setupFiles).toContain(
      "<rootDir>/test/helpers/assert-test-database.js",
    );
  });

  it.each([".github/workflows/ci.yml", "scripts/local-env.sh"])(
    "%s marks the server it creates",
    (file) => {
      expect(read(file)).toContain(
        `COMMENT ON DATABASE postgres IS '${guard.SERVER_MARK}'`,
      );
    },
  );

  it("CI names the approved destination", () => {
    const ci = read(".github/workflows/ci.yml");
    for (const line of [
      `DATABASE_PORT: ${guard.TEST_TARGET.port}`,
      `- ${guard.TEST_TARGET.port}:5432`,
      `DATABASE_NAME: ${guard.TEST_TARGET.database}`,
      `DATABASE_USER: ${guard.TEST_TARGET.user}`,
      `DATABASE_APP_USER: ${guard.TEST_TARGET.appUser}`,
      `POSTGRES_USER: ${guard.TEST_TARGET.user}`,
    ]) {
      expect(ci).toContain(line);
    }
  });

  it("no suite starts a process, a worker or a second `pg`", () => {
    const escape =
      /["'](node:)?(child_process|worker_threads|cluster)["']|resetModules|isolateModules|jest\.(mock|unmock)\(["']pg["']|requireActual[^(]*\(["']pg["']/;
    const walk = (dir: string): string[] =>
      readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(`${dir}/${entry.name}`)
          : [`${dir}/${entry.name}`],
      );
    const files = walk("backend/test").filter((file) => /\.[jt]s$/.test(file));
    expect(files.length).toBeGreaterThan(300);
    expect(files.filter((file) => escape.test(read(file)))).toEqual([]);
  });
});
