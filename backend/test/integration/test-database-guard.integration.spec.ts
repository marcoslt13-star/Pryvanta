/**
 * The live half of `src/common/test-database-guard.spec.ts`: in a real run, no
 * later configuration can move a connection off the verified test server.
 */
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { ConfigModule } from "@nestjs/config";
import { Client, Pool } from "pg";
import { DataSource } from "typeorm";

const destination = () => ({
  host: process.env.DATABASE_HOST as string,
  port: Number(process.env.DATABASE_PORT),
  user: process.env.DATABASE_USER as string,
  password: process.env.DATABASE_PASSWORD as string,
  database: process.env.DATABASE_NAME as string,
});

describe("test database guard (live)", () => {
  it("connects to the verified test server", async () => {
    const client = new Client(destination());
    await client.connect();
    const { rows } = await client.query("SELECT current_database() AS db");
    await client.end();
    expect(rows[0].db).toBe(process.env.DATABASE_NAME);
  });

  it("is not redirected by a .env file ConfigModule loads", async () => {
    const before = destination();
    const dir = mkdtempSync(join(tmpdir(), "guard-env-"));
    const file = join(dir, ".env");
    writeFileSync(
      file,
      "DATABASE_HOST=db.example.com\nDATABASE_PORT=1\n" +
        "DATABASE_NAME=pryvanta_dev\nDATABASE_USER=pryvanta_owner\n",
    );
    try {
      await ConfigModule.forRoot({ envFilePath: file });
      expect(destination()).toEqual(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ["another port", { port: Number(process.env.DATABASE_PORT) + 1 }],
    ["the development database", { database: "pryvanta_dev" }],
    ["the development owner", { user: "pryvanta_owner" }],
  ])("refuses a later override to %s", async (_label, override) => {
    const options = { ...destination(), ...override };
    await expect(new Client(options).connect()).rejects.toThrow(
      "Refusing database connection",
    );
    await expect(new Pool(options).query("SELECT 1")).rejects.toThrow(
      "Refusing database connection",
    );
    const { user, ...rest } = options;
    const dataSource = new DataSource({
      type: "postgres",
      username: user,
      ...rest,
    });
    await expect(dataSource.initialize()).rejects.toThrow(
      "Refusing database connection",
    );
  });
});
