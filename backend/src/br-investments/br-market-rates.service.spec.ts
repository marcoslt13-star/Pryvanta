import { BrMarketRatesService, parseSeries } from "./br-market-rates.service";

const body = [{ data: "31/12/2026", valor: "11.15" }];

describe("parseSeries", () => {
  it("reads the newest row", () => {
    expect(parseSeries(body)).toEqual({ value: 11.15, date: "2026-12-31" });
  });

  it.each([
    null,
    [],
    [{}],
    [{ data: "31/02/2026", valor: "1" }],
    [{ data: "31/12/2026", valor: "" }],
    [{ data: "31/12/2026", valor: "n/d" }],
  ])("answers null for %j", (input) => {
    expect(parseSeries(input)).toBeNull();
  });
});

describe("BrMarketRatesService", () => {
  const health = {
    assertAvailable: jest.fn(() => "closed"),
    recordSuccess: jest.fn(),
    recordFailure: jest.fn(() => true),
    releaseProbe: jest.fn(),
    logFailure: jest.fn(),
  };
  const rates = {
    getRateForDate: jest.fn(),
    resolveStoredRate: jest.fn(),
  };
  const fetchMock = jest.fn();
  const original = global.fetch;
  const build = () => new BrMarketRatesService(health as never, rates as never);

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as never;
    fetchMock.mockResolvedValue({ ok: true, json: async () => body });
    rates.resolveStoredRate.mockResolvedValue({
      rate: 5.4,
      observedOn: "2026-12-31",
    });
  });
  afterAll(() => {
    global.fetch = original;
  });

  it("answers each figure with its date, asking each series once", async () => {
    const service = build();
    const first = await service.latest();

    expect(first.selic).toEqual({ value: 11.15, date: "2026-12-31" });
    expect(first.usd).toEqual({ value: 5.4, date: "2026-12-31" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("answers null, not a default, when a source does not answer", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    rates.resolveStoredRate.mockResolvedValue({
      rate: null,
      observedOn: null,
    });

    const answer = await build().latest();

    expect(answer).toEqual({
      cdi: null,
      selic: null,
      ipca: null,
      eur: null,
      usd: null,
    });
    expect(health.recordFailure).toHaveBeenCalledTimes(3);
  });
});
