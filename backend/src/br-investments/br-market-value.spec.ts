import {
  brValuesByAccount,
  BrRows,
  firstBrBalanceDate,
} from "./br-market-value";

const application = (id: string, assetId: string, amount: number) =>
  ({
    id,
    assetId,
    accountId: "acc",
    loadId: "load",
    applicationDate: "2025-01-10",
    integralisationDate: null,
    amount,
    quantity: null,
    purchaseCosts: null,
    createdAt: new Date("2026-01-01"),
  }) as never;

const balance = (
  applicationId: string,
  valuationDate: string,
  grossBalance: number | null,
  netBalance: number | null,
) => ({ applicationId, valuationDate, grossBalance, netBalance }) as never;

const rows: BrRows = {
  applications: [application("p1", "a1", 1000), application("p2", "a2", 500)],
  events: [],
  allocations: [],
  valuations: [
    balance("p1", "2026-03-31", 1100, 1080),
    balance("p1", "2026-06-30", 1200, 1160),
    balance("p2", "2026-06-30", null, 520),
  ],
  loads: [
    {
      id: "load",
      assetId: "a1",
      accountId: "acc",
      referenceDate: "2026-06-30",
      interestReceived: 50,
    } as never,
  ],
  assets: new Map([
    ["a1", { name: "CDB" } as never],
    ["a2", { name: "LCI" } as never],
  ]),
};

describe("Brazilian market values", () => {
  it("values an account by the gross balance and keeps the net beside it", () => {
    const account = brValuesByAccount(rows).get("acc")!;

    expect([account.value, account.cost, account.unpricedCost]).toEqual([
      1200, 1000, 500,
    ]);
    expect(account.unpricedCount).toBe(1);
    expect(account.titles.map((t) => [t.name, t.gross, t.net])).toEqual([
      ["CDB", 1200, 1160],
      ["LCI", null, 520],
    ]);
  });

  it("values the past by the balances known by then", () => {
    expect(brValuesByAccount(rows, "2026-04-30").get("acc")!.value).toBe(1100);
    expect(brValuesByAccount(rows, "2026-01-31").size).toBe(0);
    expect(firstBrBalanceDate(rows)).toBe("2026-03-31");
  });

  it("answers each title's net profit, with what it already paid", () => {
    const [cdb, lci] = brValuesByAccount(rows).get("acc")!.titles;

    // 1160 net today + 50 received - 1000 applied.
    expect([cdb.netProfit, cdb.received]).toEqual([210, 50]);
    expect(cdb.totalPercent).toBeCloseTo(0.21);
    expect(cdb.yearlyPercent).toBeGreaterThan(0);
    expect(cdb.since).toBe("2025-01-10");
    expect(lci.netProfit).toBe(20);
  });
});
