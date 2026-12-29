import { BrLot, replayLots } from "./br-ledger.rules";
import { planEvent } from "./br-event.rules";
import { summarize, yearlyRate } from "./br-summary.rules";
import { BrEventInputDto } from "./dto/br-event.dto";
import { BrApplication } from "./entities/br-application.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrValuation } from "./entities/br-valuation.entity";

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const application = (
  id: string,
  applicationDate: string,
  amount: number,
  quantity: number | null = null,
) =>
  ({
    id,
    loadId: null,
    applicationDate,
    integralisationDate: null,
    amount,
    quantity,
    purchaseCosts: null,
    createdAt: at(applicationDate),
  }) as BrApplication;
const balance = (applicationId: string, gross: number, net: number) =>
  ({
    applicationId,
    valuationDate: "2026-06-01",
    grossBalance: gross,
    netBalance: net,
    createdAt: at("2026-06-01"),
  }) as BrValuation;
const lotsOf = (rows: BrApplication[]): BrLot[] => replayLots(rows, [], [], []);
const input = (patch: Partial<BrEventInputDto>): BrEventInputDto => ({
  assetId: "a",
  accountId: "c",
  eventType: "REDEMPTION",
  tradeDate: "2026-06-10",
  ...patch,
});

describe("planEvent", () => {
  it("takes the principal of a partial redemption by value (E1)", () => {
    const plan = planEvent(
      input({ gross: 22950, balanceLeft: 53550, incomeTax: 67.5 }),
      "CDB",
      lotsOf([application("1", "2024-05-15", 75000)]),
    );
    expect(plan.allocations).toEqual([
      { applicationId: "1", principal: 22500, quantity: null, closes: false },
    ]);
    expect(plan.balanceLeft?.grossBalance).toBe(53550);
  });

  it("sells the oldest Tesouro Direto purchase first", () => {
    const plan = planEvent(
      input({ gross: 9000, quantity: 3, applicationId: "new" }),
      "TESOURO_DIRETO",
      lotsOf([
        application("new", "2025-09-04", 4310, 2),
        application("old", "2025-02-10", 8400, 2),
      ]),
    );
    expect(plan.allocations).toEqual([
      { applicationId: "old", principal: 8400, quantity: 2, closes: true },
      { applicationId: "new", principal: 2155, quantity: 1, closes: false },
    ]);
  });

  it("cancels quotas without consuming the cost (E4)", () => {
    const plan = planEvent(
      input({
        eventType: "COME_COTAS",
        quantity: 13.636364,
        incomeTax: 150,
      }),
      "FUND",
      lotsOf([application("1", "2025-04-03", 10000, 1000)]),
    );
    expect(plan.allocations[0]).toMatchObject({
      principal: 0,
      quantity: 13.636364,
    });
    expect(plan.gross).toBe(0);
  });

  it.each([
    ["an event the product does not admit", { eventType: "COME_COTAS" }],
    ["a redemption with no balance left informed", { gross: 100 }],
    ["discounts above the amount", { eventType: "INTEREST", gross: 1, iof: 2 }],
    [
      "a date before the purchase",
      { tradeDate: "2024-01-01", gross: 1, redeemedAll: true },
    ],
  ])("refuses %s", (_name, patch) => {
    expect(() =>
      planEvent(
        input(patch as Partial<BrEventInputDto>),
        "CDB",
        lotsOf([application("1", "2024-05-15", 75000)]),
      ),
    ).toThrow();
  });
});

describe("summarize", () => {
  const rows = [application("1", "2025-06-01", 1000)];
  const values = [balance("1", 1200, 1150)];

  it("adds what was received to the net balance", () => {
    const interest = {
      id: "e",
      eventType: "INTEREST",
      tradeDate: "2026-01-10",
      gross: 100,
      incomeTax: 15,
      iof: 0,
      fees: 0,
      reversedEventId: null,
      createdAt: at("2026-01-10"),
    } as BrEvent;
    const lots = replayLots(rows, [interest], [], values);
    const { summary } = summarize(lots, [interest], []);
    expect(summary).toMatchObject({
      netProfit: 235,
      taxes: 15,
      onRedemption: 50,
      grossProfit: 300,
    });
  });

  it("leaves the profit unknown after a movement changes the balance", () => {
    const redemption = {
      id: "e",
      eventType: "REDEMPTION",
      tradeDate: "2026-07-01",
      gross: 500,
      incomeTax: 0,
      iof: 0,
      fees: 0,
      reversedEventId: null,
      createdAt: at("2026-07-01"),
    } as BrEvent;
    const part = {
      eventId: "e",
      applicationId: "1",
      principal: 400,
      quantity: null,
      closes: false,
    } as BrEventAllocation;
    const lots = replayLots(rows, [redemption], [part], values);
    expect(lots[0]).toMatchObject({ principal: 600, stale: true });
    expect(summarize(lots, [redemption], []).summary).toMatchObject({
      netProfit: null,
      missing: "netBalance",
    });
  });

  it("gives a yearly rate only over 90 days or more", () => {
    const flows = [
      { date: "2025-01-01", amount: -1000 },
      { date: "2026-01-01", amount: 1100 },
    ];
    expect(yearlyRate(flows)).toBeCloseTo(0.1, 6);
    expect(
      yearlyRate([flows[0], { date: "2025-02-01", amount: 1100 }]),
    ).toBeNull();
  });
});
