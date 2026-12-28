import { BadRequestException, ConflictException } from "@nestjs/common";
import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { AccountType } from "@/accounts/entities/account.entity";
import { BrAssetsService } from "@/br-investments/br-assets.service";
import { BrInvestmentsModule } from "@/br-investments/br-investments.module";
import { BrPositionsService } from "@/br-investments/br-positions.service";
import { withUserContext } from "@/common/db/with-context";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

describe("Brazilian opening load (integration)", () => {
  jest.setTimeout(60000);

  let module: TestingModule;
  let db: DataSource;
  let positions: BrPositionsService;
  let assets: BrAssetsService;
  let accounts: AccountsService;
  let userId: string;
  let accountId: string;
  let assetId: string;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      BrInvestmentsModule,
    ]);
    db = module.get(DataSource);
    positions = module.get(BrPositionsService);
    assets = module.get(BrAssetsService, { strict: false });
    accounts = module.get(AccountsService, { strict: false });
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "br_valuations",
      "br_opening_loads",
      "br_applications",
      "br_assets",
      "investment_transactions",
      "transactions",
      "accounts",
      "users",
    ]);
    userId = (await createTestUserDirect(db)).id;
    await db.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('BRL', 'Real', 'R$', 2) ON CONFLICT (code) DO NOTHING`,
    );
    await db.query(
      `INSERT INTO user_preferences (user_id, brazil_market_enabled)
       VALUES ($1, true)
       ON CONFLICT (user_id) DO UPDATE SET brazil_market_enabled = true`,
      [userId],
    );
    accountId = (
      await createTestAccount(db, userId, {
        name: "Broker",
        accountType: AccountType.INVESTMENT,
        currencyCode: "BRL",
      })
    ).id;
    [{ id: assetId }] = await db.query(
      `INSERT INTO br_assets (user_id, product, name, issuer_name, currency_code)
       VALUES ($1, 'CDB', 'CDB', 'Issuer', 'BRL') RETURNING id`,
      [userId],
    );
  });

  const load = (idempotencyKey = "11111111-1111-4111-8111-111111111111") => ({
    idempotencyKey,
    assetId,
    accountId,
    referenceDate: "2026-06-30",
    isAggregate: false,
    rows: [
      {
        applicationDate: "2025-01-10",
        amount: 1000,
        grossBalance: 1150,
        netBalance: 1120,
      },
      { applicationDate: "2025-03-10", amount: 500 },
    ],
  });

  const confirm = (input = load()) =>
    withUserContext(userId, () => positions.confirm(userId, input));

  const count = async (table: string): Promise<number> =>
    (await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;

  it("writes each purchase and its balance, and no ledger row (INV-BR-007)", async () => {
    const result = await confirm();

    expect(
      result.map((p) => [p.amount, p.valuation?.netBalance ?? null]),
    ).toEqual([
      [1000, 1120],
      [500, null],
    ]);
    expect(await count("transactions")).toBe(0);
    expect(await count("investment_transactions")).toBe(0);
  });

  it("writes once when a confirmation is repeated (INV-BR-008)", async () => {
    await confirm();
    await confirm();

    expect(await count("br_applications")).toBe(2);
  });

  it("keeps one balance per purchase and date", async () => {
    const [first] = await confirm();

    for (const netBalance of [1130, 1140]) {
      await withUserContext(userId, () =>
        positions.updateBalances(userId, {
          valuationDate: "2026-07-31",
          rows: [{ applicationId: first.id, netBalance }],
        }),
      );
    }

    expect(await count("br_valuations")).toBe(2);
  });

  it("refuses international rows in the account afterwards (INV-BR-004)", async () => {
    await confirm();

    await expect(
      db.query(
        `INSERT INTO investment_transactions
           (user_id, account_id, action, transaction_date, total_amount)
         VALUES ($1, $2, 'INTEREST', '2026-07-01', 1)`,
        [userId, accountId],
      ),
    ).rejects.toMatchObject({
      driverError: { constraint: "br_account_exclusive" },
    });
  });

  it("refuses an account that already holds international rows", async () => {
    await db.query(
      `INSERT INTO investment_transactions
         (user_id, account_id, action, transaction_date, total_amount)
       VALUES ($1, $2, 'INTEREST', '2026-07-01', 1)`,
      [userId, accountId],
    );

    await expect(confirm()).rejects.toBeInstanceOf(BadRequestException);
    expect(await count("br_opening_loads")).toBe(0);
  });

  it("protects the title and the account while purchases exist", async () => {
    await confirm();

    await expect(
      withUserContext(userId, () => assets.remove(userId, assetId)),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      withUserContext(userId, () => accounts.delete(userId, accountId)),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("undoes a whole load", async () => {
    const [first] = await confirm();

    await withUserContext(userId, () =>
      positions.removeLoad(userId, first.loadId as string),
    );

    expect(await count("br_applications")).toBe(0);
    expect(await count("br_valuations")).toBe(0);
  });
});
