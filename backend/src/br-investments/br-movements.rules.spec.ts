import { BrLot, replayLots } from "./br-ledger.rules";
import { BrMovementTerms, planEvent } from "./br-event.rules";
import { quotaBalances } from "./br-quota-balance.rules";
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

const terms = (product: BrMovementTerms["product"]): BrMovementTerms => ({
  product,
  taxRegime: null,
  comeCotas: null,
});
const CDB = terms("CDB");
const TREASURY = terms("TESOURO_DIRETO");
const FUND = terms("FUND");
const STOCK_FUND: BrMovementTerms = {
  product: "FUND",
  taxRegime: "EQUITY",
  comeCotas: "NOT_SUBJECT",
};
/** Three purchases of a stock fund, figures as a bank statement shows them. */
const fundLots = () =>
  lotsOf([
    application("1", "2024-01-05", 10000, 447.24146),
    application("2", "2024-04-05", 10000, 378.10091),
    application("3", "2024-12-09", 5000, 147.16247),
  ]);
const principalOf = (plan: { allocations: { principal: number | null }[] }) =>
  plan.allocations.reduce((sum, part) => sum + (part.principal ?? NaN), 0);

describe("a fund redemption", () => {
  it("takes the average cost from every purchase and estimates the tax", () => {
    const plan = planEvent(
      input({ gross: 2114.5, quantity: 52.56004 }),
      STOCK_FUND,
      fundLots(),
    );
    expect(plan.allocations).toHaveLength(3);
    expect(principalOf(plan)).toBeCloseTo(1351.15, 2);
    expect(plan.incomeTax).toBe(114.5);
    expect(plan.incomeTaxEstimated).toBe(true);
  });

  it("keeps the tax the statement shows", () => {
    const plan = planEvent(
      input({ gross: 2114.5, quantity: 52.56004, incomeTax: 110 }),
      STOCK_FUND,
      fundLots(),
    );
    expect(plan).toMatchObject({ incomeTax: 110, incomeTaxEstimated: false });
  });

  it("estimates nothing for a fund that is not a stock fund", () => {
    const plan = planEvent(
      input({ gross: 2114.5, quantity: 52.56004 }),
      FUND,
      fundLots(),
    );
    expect(plan).toMatchObject({ incomeTax: 0, incomeTaxEstimated: false });
  });
});

describe("balances from a quota value", () => {
  const held = () => lotsOf([application("1", "2024-01-05", 1000, 100)]);

  it("gives a stock fund its net after 15% of the gain", () => {
    expect(quotaBalances(held(), STOCK_FUND, 12, "2026-06-01")).toEqual([
      {
        applicationId: "1",
        grossBalance: 1200,
        netBalance: 1170,
        incomeTax: 30,
      },
    ]);
  });

  it("leaves the net unknown for another fund or a young purchase", () => {
    expect(quotaBalances(held(), FUND, 12, "2026-06-01")![0]).toMatchObject({
      grossBalance: 1200,
      netBalance: null,
    });
    expect(
      quotaBalances(held(), STOCK_FUND, 12, "2024-01-20")![0].netBalance,
    ).toBeNull();
  });

  it("is unknown when a purchase has no quotas", () => {
    const lots = lotsOf([application("1", "2024-01-05", 1000)]);
    expect(quotaBalances(lots, STOCK_FUND, 12, "2026-06-01")).toBeNull();
  });
});

describe("planEvent", () => {
  it.each([
    ["a redemption of a title paid at maturity", { liquidity: "AT_MATURITY" }],
    [
      "a redemption inside the grace period",
      { liquidity: "AFTER_GRACE", graceEndDate: "2027-01-01" },
    ],
  ])("refuses %s", (_name, contract) => {
    expect(() =>
      planEvent(
        input({ gross: 100, redeemedAll: true }),
        { ...CDB, ...(contract as Partial<BrMovementTerms>) },
        lotsOf([application("1", "2024-05-15", 75000)]),
      ),
    ).toThrow();
  });

  it("refuses come-cotas on a fund that has none", () => {
    expect(() =>
      planEvent(
        input({ eventType: "COME_COTAS", quantity: 1, incomeTax: 1 }),
        STOCK_FUND,
        fundLots(),
      ),
    ).toThrow();
  });

  it("takes the principal of a partial redemption by value (E1)", () => {
    const plan = planEvent(
      input({ gross: 22950, balanceLeft: 53550, incomeTax: 67.5 }),
      CDB,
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
      TREASURY,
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
      FUND,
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
        CDB,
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
