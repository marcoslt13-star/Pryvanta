import {
  BrTreasuryLot,
  IOF_PERCENT_BY_DAY,
  treasuryFigures,
} from "./br-treasury.rules";

const lot = (over: Partial<BrTreasuryLot> = {}): BrTreasuryLot => ({
  titleKind: "IPCA",
  quantity: 2,
  price: 2627.92,
  principal: 5000,
  applicationDate: "2025-03-10",
  priceDate: "2026-12-30",
  selicTotal: null,
  ...over,
});

describe("treasuryFigures", () => {
  it("works the specification example out", () => {
    expect(treasuryFigures(lot())).toEqual({
      gross: 5255.84,
      iof: 0,
      incomeTax: 44.77,
      custodyFee: 19.01,
      net: 5192.06,
    });
  });

  it("keeps the IOF table of the decree", () => {
    expect(IOF_PERCENT_BY_DAY).toHaveLength(30);
    expect(IOF_PERCENT_BY_DAY[0]).toBe(96);
    expect(IOF_PERCENT_BY_DAY[9]).toBe(66);
    expect(IOF_PERCENT_BY_DAY[29]).toBe(0);
  });

  it("takes IOF first, then income tax on the rest", () => {
    const figures = treasuryFigures(
      lot({
        quantity: 1,
        price: 10040,
        principal: 10000,
        applicationDate: "2026-12-20",
      }),
    );
    expect(figures.iof).toBe(26.4);
    expect(figures.incomeTax).toBe(3.06);
  });

  it("taxes nothing on a loss", () => {
    const figures = treasuryFigures(lot({ price: 2000 }));
    expect(figures.incomeTax).toBe(0);
    expect(figures.iof).toBe(0);
  });

  it("charges Selic custody only above 10,000, shared by gross", () => {
    const selic = lot({
      titleKind: "SELIC",
      quantity: 1,
      price: 15000,
      applicationDate: "2025-12-30",
    });
    expect(treasuryFigures({ ...selic, selicTotal: 20000 }).custodyFee).toBe(
      15,
    );
    expect(treasuryFigures({ ...selic, selicTotal: 9000 }).custodyFee).toBe(0);
    expect(treasuryFigures({ ...selic, selicTotal: null }).net).toBeNull();
  });

  it.each(["RENDA_MAIS", "EDUCA_MAIS"] as const)(
    "leaves the net of %s unknown",
    (titleKind) => {
      const figures = treasuryFigures(lot({ titleKind }));
      expect(figures.custodyFee).toBeNull();
      expect(figures.net).toBeNull();
      expect(figures.incomeTax).toBe(44.77);
    },
  );

  it("knows only the gross without a purchase date or cost", () => {
    expect(treasuryFigures(lot({ applicationDate: null }))).toEqual({
      gross: 5255.84,
      iof: null,
      incomeTax: null,
      custodyFee: null,
      net: null,
    });
    expect(treasuryFigures(lot({ principal: null })).net).toBeNull();
  });
});
