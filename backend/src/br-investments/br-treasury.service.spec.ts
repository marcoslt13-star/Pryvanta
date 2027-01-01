import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { UserPreference } from "../users/entities/user-preference.entity";
import { BrDerivedState } from "./br-derived-state";
import { BrTreasuryPricesService } from "./br-treasury-prices.service";
import { BrTreasuryService } from "./br-treasury.service";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrValuation } from "./entities/br-valuation.entity";

jest.mock("../common/db/scoped-db", () => ({
  withScopedDb: (source: { manager: unknown }, fn: (m: unknown) => unknown) =>
    Promise.resolve(fn(source.manager)),
}));

const PRICES = {
  priceDate: "2026-12-30",
  prices: new Map([["Tesouro IPCA+|2035-05-15", 2627.92]]),
};

const asset = (id: string, over: Partial<BrAsset> = {}) => ({
  id,
  name: id,
  titleKind: "IPCA",
  maturityDate: "2035-05-15",
  ...over,
});

const application = (id: string, assetId: string, over = {}) => ({
  id,
  assetId,
  accountId: "account",
  applicationDate: "2025-03-10",
  amount: 5000,
  quantity: 2,
  createdAt: new Date("2025-03-10"),
  ...over,
});

function setup(
  options: {
    assets?: unknown[];
    applications?: unknown[];
    valuations?: unknown[];
    prices?: typeof PRICES | null;
  } = {},
) {
  const {
    assets = [asset("title")],
    applications = [application("lot", "title")],
    valuations = [],
    prices = PRICES,
  } = options;
  const query = jest.fn().mockResolvedValue([]);
  const rows = new Map<unknown, unknown[]>([
    [BrAsset, assets],
    [BrApplication, applications],
    [BrValuation, valuations],
  ]);
  const manager = {
    query,
    getRepository: (entity: unknown) => ({
      find: jest.fn().mockResolvedValue(rows.get(entity) ?? []),
      count: jest.fn().mockResolvedValue(applications.length),
      findOne: jest
        .fn()
        .mockResolvedValue(
          entity === UserPreference ? { brazilMarketEnabled: true } : null,
        ),
    }),
  };
  const latest = jest.fn().mockResolvedValue(prices);
  const changed = jest.fn();
  const service = new BrTreasuryService(
    { manager } as unknown as DataSource,
    { latest, latestWithin: latest } as unknown as BrTreasuryPricesService,
    { changed } as unknown as BrDerivedState,
  );
  return { service, query, latest, changed };
}

describe("BrTreasuryService", () => {
  it("previews without writing", async () => {
    const { service, query } = setup();
    const plan = await service.preview("user");
    expect(plan.rows[0].figures?.gross).toBe(5255.84);
    expect(query).not.toHaveBeenCalled();
  });

  it("writes what was previewed and recomputes the account", async () => {
    const { service, query, changed } = setup();
    await service.apply("user", "2026-12-30");
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE br_valuations.source = 'TREASURY'"),
      ["user", "lot", "2026-12-30", 5255.84, 5192.06, 44.77, 0, 19.01],
    );
    expect(changed).toHaveBeenCalledWith("user", ["account"]);
  });

  it("refuses another price date and writes nothing", async () => {
    const { service, query } = setup();
    await expect(service.apply("user", "2026-12-29")).rejects.toThrow(
      ConflictException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it("says the source did not answer", async () => {
    const { service } = setup({ prices: null });
    await expect(service.preview("user")).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it("asks the reader to wait while the file arrives", async () => {
    const { service, query, latest } = setup();
    latest.mockResolvedValue("pending");
    expect(await service.preview("user")).toMatchObject({ pending: true });
    await expect(service.apply("user", "2026-12-30")).rejects.toThrow(
      ConflictException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it("does not download with no Tesouro purchase", async () => {
    const { service, latest } = setup({ assets: [], applications: [] });
    expect(await service.preview("user")).toEqual({
      priceDate: null,
      rows: [],
    });
    expect(latest).not.toHaveBeenCalled();
  });

  it.each([
    ["terms", { assets: [asset("title", { titleKind: null })] }],
    ["notListed", { assets: [asset("title", { maturityDate: "2036-01-01" })] }],
    [
      "quantity",
      { applications: [application("lot", "title", { quantity: null })] },
    ],
    [
      "beforePurchase",
      {
        applications: [
          application("lot", "title", { applicationDate: "2026-12-31" }),
        ],
      },
    ],
    [
      "informed",
      {
        valuations: [
          {
            applicationId: "lot",
            valuationDate: "2026-12-30",
            grossBalance: 1,
            source: "INFORMED",
          },
        ],
      },
    ],
  ])("leaves a purchase alone: %s", async (reason, options) => {
    const { service, query, changed } = setup(options);
    const plan = await service.apply("user", "2026-12-30");
    expect(plan.rows[0].skipped).toBe(reason);
    expect(query).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});
