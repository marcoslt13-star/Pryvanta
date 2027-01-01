import { fundBalanceList } from "./br-fund-balance.rules";
import { BrLot } from "./br-ledger.rules";
import { quotaBalances } from "./br-quota-balance.rules";
import { BrApplication } from "./entities/br-application.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation } from "./entities/br-valuation.entity";

const FUND = {
  product: "FUND" as const,
  taxRegime: null,
  comeCotas: null,
};
const lot = (id: string, quantity: number) =>
  ({
    id,
    quantity,
    principal: 100,
    closed: false,
    applicationDate: "2026-01-02",
  }) as BrLot;

describe("fund balances copied from the statement", () => {
  it("adds up to the stated gross and net to the cent", () => {
    const result = quotaBalances(
      [lot("a", 1), lot("b", 1), lot("c", 1)],
      FUND,
      33.33,
      "2026-12-31",
      { gross: 100, net: 90 },
    )!;

    expect(result.map((r) => r.grossBalance)).toEqual([33.33, 33.33, 33.34]);
    expect(result.map((r) => r.netBalance)).toEqual([30, 30, 30]);
    expect(result.every((r) => r.incomeTax === null)).toBe(true);
  });

  it("leaves the net unknown when the statement's is not given", () => {
    const result = quotaBalances([lot("a", 2)], FUND, 10, "2026-12-31")!;

    expect(result[0]).toMatchObject({ grossBalance: 20, netBalance: null });
  });

  it("lists only the balances entered on their own", () => {
    const written = new Date("2026-12-01T10:00:00Z");
    const later = new Date("2026-12-31T10:00:00Z");
    const application = {
      id: "a",
      loadId: "l",
      assetId: "f",
      accountId: "c",
    } as BrApplication;
    const value = (valuationDate: string, createdAt: Date, net: number) =>
      ({
        applicationId: "a",
        valuationDate,
        createdAt,
        grossBalance: 50,
        netBalance: net,
      }) as BrValuation;

    const list = fundBalanceList(
      {
        applications: [application],
        valuations: [
          value("2026-12-01", written, 1),
          value("2026-12-15", written, 2),
          value("2026-12-31", later, 3),
        ],
        events: [
          {
            assetId: "f",
            accountId: "c",
            tradeDate: "2026-12-15",
            createdAt: written,
          } as BrEvent,
        ],
        loads: [
          {
            id: "l",
            referenceDate: "2026-12-01",
            createdAt: written,
          } as BrOpeningLoad,
        ],
      },
      new Set(["f"]),
    );

    expect(list).toEqual([
      {
        assetId: "f",
        accountId: "c",
        valuationDate: "2026-12-31",
        grossBalance: 50,
        netBalance: 3,
      },
    ]);
  });
});
