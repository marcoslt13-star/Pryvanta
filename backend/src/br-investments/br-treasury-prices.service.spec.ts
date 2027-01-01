import { ProviderHealthService } from "../provider-health/provider-health.service";
import { BrTreasuryPricesService } from "./br-treasury-prices.service";

const FILE =
  "Tipo Titulo;Data Vencimento;Data Base;PU Venda Manha\n" +
  "Tesouro Selic;01/03/2031;30/12/2026;20515,39\n";

const health = {
  assertAvailable: jest.fn(() => "open-gate"),
  recordSuccess: jest.fn(),
  recordFailure: jest.fn(() => true),
  releaseProbe: jest.fn(),
  logFailure: jest.fn(),
} as unknown as ProviderHealthService;

describe("BrTreasuryPricesService", () => {
  const fetchSpy = jest.spyOn(global, "fetch");
  beforeEach(() => fetchSpy.mockReset());

  it("downloads once and serves the prices from memory", async () => {
    fetchSpy.mockResolvedValue(new Response(FILE));
    const service = new BrTreasuryPricesService(health);
    expect((await service.latest())?.priceDate).toBe("2026-12-30");
    await service.latest();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("says pending while the download goes on", async () => {
    fetchSpy.mockReturnValue(new Promise<Response>(() => undefined));
    const service = new BrTreasuryPricesService(health);
    expect(await service.latestWithin(1)).toBe("pending");
  });

  it("answers null after a failure without asking again at once", async () => {
    fetchSpy.mockRejectedValue(new Error("offline"));
    const service = new BrTreasuryPricesService(health);
    expect(await service.latestWithin(1000)).toBeNull();
    expect(await service.latestWithin(1000)).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
