import {
  exemptibleRate,
  monthlyIncome,
  regressiveRate,
} from "./br-monthly-income.rules";
import { BrRows } from "./br-market-value";

const application = (over: object = {}) => ({
  id: "a1",
  assetId: "cdb",
  accountId: "acc",
  applicationDate: "2025-11-01",
  integralisationDate: "2025-11-01",
  amount: 45000,
  purchaseCosts: null,
  quantity: null,
  contractedRate: null,
  loadId: null,
  createdAt: new Date("2025-11-01"),
  ...over,
});

const valuation = (date: string, gross: number, net: number) => ({
  applicationId: "a1",
  valuationDate: date,
  grossBalance: gross,
  netBalance: net,
  createdAt: new Date(date),
});

const rows = (
  asset: object = {},
  valuations = [valuation("2026-12-10", 50000, 49000)],
  lot: object = {},
): BrRows =>
  ({
    applications: [application(lot)],
    events: [],
    allocations: [],
    loads: [],
    valuations,
    assets: new Map([
      [
        "cdb",
        {
          name: "CDB",
          product: "CDB",
          rateForm: "CDI_PERCENT",
          contractedRate: 100,
          currencyCode: "BRL",
          issueDate: "2025-11-01",
          ...asset,
        },
      ],
    ]),
  }) as unknown as BrRows;

const only = (input: BrRows, rates: object = { cdi: 11 }) =>
  monthlyIncome(input, "2026-12", rates)[0];

describe("monthlyIncome", () => {
  it("forecasts the specification example, net of the regressive tax", () => {
    const line = only(rows());

    expect(line.basis).toBe("FORECAST");
    expect(line.amount).toBeCloseTo(360.3, 1);
    expect(line.percent).toBeCloseTo(0.0072, 4);
  });

  it("taxes nothing on an exempt LCA", () => {
    const line = only(
      rows({ product: "LCA", contractedRate: 92 }, [
        valuation("2026-12-10", 30000, 30000),
      ]),
    );

    expect(line.amount).toBeCloseTo(241.08, 1);
  });

  it("compounds a spread over the index", () => {
    const line = only(
      rows({ product: "LCA", rateForm: "IPCA_PLUS", contractedRate: 6 }),
      { ipca: 4 },
    );

    expect(line.amount).toBeCloseTo(50000 * ((1.04 * 1.06) ** (1 / 12) - 1), 2);
  });

  it.each([
    ["cdi", rows(), {}],
    ["balance", rows({}, []), { cdi: 11 }],
    ["rate", rows({ rateForm: null, product: "FUND" }), { cdi: 11 }],
    ["tax", rows({ product: "DEBENTURE" }), { cdi: 11 }],
    [
      "iof",
      rows({}, undefined, { applicationDate: "2026-12-05" }),
      { cdi: 11 },
    ],
    ["date", rows({}, undefined, { applicationDate: null }), { cdi: 11 }],
  ])("withholds the figure and says why: %s", (missing, input, rates) => {
    const line = only(input, rates);

    expect(line.missing).toBe(missing);
    expect(line.amount).toBeNull();
    expect(line.percent).toBeNull();
  });

  it("measures a month with both balances, without any index rate", () => {
    const line = only(
      rows({}, [
        valuation("2026-11-30", 49500, 48600),
        valuation("2026-12-31", 50000, 49000),
      ]),
      {},
    );

    expect(line).toMatchObject({
      basis: "REALIZED",
      amount: 400,
      base: 48600,
      from: "2026-11-30",
      to: "2026-12-31",
    });
  });

  it("does not count a purchase made in between as yield", () => {
    const input = rows({}, [
      valuation("2026-11-30", 49500, 48600),
      valuation("2026-12-31", 50000, 49000),
    ]);
    input.applications.push(
      application({
        id: "a2",
        applicationDate: "2026-12-15",
        amount: 1000,
      }) as never,
    );
    input.valuations.push({
      ...valuation("2026-12-31", 1010, 1005),
      applicationId: "a2",
    } as never);

    expect(only(input).amount).toBe(405);
  });
});

describe("tax rates", () => {
  it.each([
    [180, 0.225],
    [181, 0.2],
    [361, 0.175],
    [721, 0.15],
  ])("%i days is %f", (days, rate) => {
    expect(regressiveRate(days)).toBe(rate);
  });

  it("follows the exemption truth table", () => {
    expect(exemptibleRate("2026-12-31", "2026-12-31")).toBe(0);
    expect(exemptibleRate("2026-12-31", "2027-01-01")).toBe(0.05);
    expect(exemptibleRate(null, "2027-01-01")).toBe(0.05);
    expect(exemptibleRate(null, "2026-01-01")).toBeNull();
  });
});
