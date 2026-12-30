import { brExternalRows, brInvestedRows } from "../net-worth/br-flows.util";
import { BrRows } from "./br-market-value";
import { buildBrSeries } from "./br-series";

const application = (id: string, over: object = {}) => ({
  id,
  loadId: "load",
  assetId: "asset",
  accountId: "account",
  applicationDate: "2025-01-10",
  integralisationDate: null,
  createdAt: new Date("2026-12-01"),
  amount: 100000,
  quantity: null,
  purchaseCosts: null,
  ...over,
});
const valuation = (valuationDate: string, grossBalance: number) => ({
  applicationId: "a",
  valuationDate,
  grossBalance,
  netBalance: null,
  createdAt: new Date(`${valuationDate}T12:00:00Z`),
});
const event = (eventType: string, tradeDate: string, gross: number) => ({
  id: "e",
  assetId: "asset",
  accountId: "account",
  eventType,
  tradeDate,
  gross,
  incomeTax: 100,
  iof: 0,
  fees: 0,
  reversedEventId: null,
  applicationId: null,
  createdAt: new Date(`${tradeDate}T13:00:00Z`),
});
const series = (over: Partial<Record<keyof BrRows, unknown>> = {}) =>
  buildBrSeries({
    applications: [application("a")],
    events: [],
    allocations: [],
    valuations: [valuation("2026-12-23", 112000)],
    loads: [],
    assets: new Map([["asset", { name: "CDB", currencyCode: "BRL" }]]),
    ...over,
  } as unknown as BrRows);

describe("buildBrSeries", () => {
  it("brings an opening position in at its first balance, with no result", () => {
    const br = series();
    expect(br.on("2026-12-22")).toEqual([]);
    expect(br.on("2026-12-30")[0].value).toBe(112000);
    expect(br.flows).toEqual([
      expect.objectContaining({
        date: "2026-12-23",
        kind: "in",
        amount: 112000,
      }),
    ]);
  });

  it("brings a purchase in at the principal applied", () => {
    const br = series({
      applications: [application("a", { loadId: null })],
    });
    expect(br.flows[0].amount).toBe(100000);
  });

  it("records a partial redemption only once a later balance shows it", () => {
    const events = [event("REDEMPTION", "2026-12-28", 10000)];
    const allocations = [
      {
        eventId: "e",
        applicationId: "a",
        principal: 9000,
        quantity: null,
        closes: false,
      },
    ];
    expect(series({ events, allocations }).flows).toHaveLength(1);

    const br = series({
      events,
      allocations,
      valuations: [
        valuation("2026-12-23", 112000),
        valuation("2026-12-29", 102000),
      ],
    });
    expect(br.flows[1]).toEqual(
      expect.objectContaining({
        date: "2026-12-29",
        kind: "out",
        amount: 9900,
      }),
    );
  });

  it("records a full redemption on its own day", () => {
    const br = series({
      events: [event("REDEMPTION", "2026-12-28", 113000)],
      allocations: [
        {
          eventId: "e",
          applicationId: "a",
          principal: 100000,
          quantity: null,
          closes: true,
        },
      ],
    });
    expect(br.on("2026-12-28")).toEqual([]);
    expect(br.flows[1]).toEqual(
      expect.objectContaining({ date: "2026-12-28", amount: 112900 }),
    );
  });

  it("hands the folds the window's flows, signed at the portfolio's edge", () => {
    const br = series({
      events: [event("INTEREST", "2026-12-28", 1100)],
      valuations: [
        valuation("2026-12-23", 112000),
        valuation("2026-12-29", 111000),
      ],
    });
    expect(brInvestedRows(br, "2026-12-23", "2026-12-30")).toEqual([
      expect.objectContaining({ action: "DIVIDEND", total: 1000 }),
    ]);
    expect(brExternalRows(br, "2026-12-22", "2026-12-30")).toEqual([
      { date: "2026-12-23", currency: "BRL", amount: 112000 },
      { date: "2026-12-29", currency: "BRL", amount: -1000 },
    ]);
  });
});
