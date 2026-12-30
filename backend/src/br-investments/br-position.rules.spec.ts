import { BadRequestException } from "@nestjs/common";
import {
  openingTotals,
  toOpeningRows,
  assertBalancesConsistent,
} from "./br-position.rules";
import { BrOpeningLoadDto, BrOpeningRowDto } from "./dto/br-position.dto";

const load = (
  rows: BrOpeningRowDto[],
  over: Partial<BrOpeningLoadDto> = {},
): BrOpeningLoadDto => ({
  assetId: "a",
  accountId: "b",
  referenceDate: "2026-06-30",
  isAggregate: false,
  rows,
  ...over,
});

const purchase = { applicationDate: "2025-01-10", amount: 1000 };

describe("toOpeningRows", () => {
  it("keeps what was not informed as unknown, never zero", () => {
    const [row] = toOpeningRows(load([purchase]), "CDB", 4);

    expect(row).toEqual({
      applicationDate: "2025-01-10",
      integralisationDate: null,
      amount: 1000,
      quantity: null,
      purchaseCosts: null,
      grossBalance: null,
      netBalance: null,
      incomeTax: null,
      iof: null,
      custodyFee: null,
      contractedRate: null,
    });
  });

  it("accepts an aggregate position with only today's balance", () => {
    const rows = toOpeningRows(
      load([{ grossBalance: 500 }], { isAggregate: true }),
      "FUND",
      4,
    );

    expect(rows[0].amount).toBeNull();
    expect(rows[0].applicationDate).toBeNull();
  });

  it.each<[string, BrOpeningLoadDto]>([
    ["a purchase with no date", load([{ amount: 1000 }])],
    ["a purchase with no amount", load([{ applicationDate: "2025-01-10" }])],
    [
      "a date after the balance",
      load([{ ...purchase, applicationDate: "2026-07-01" }]),
    ],
    [
      "a balance in the future",
      load([purchase], { referenceDate: "2999-01-01" }),
    ],
    [
      "net above gross",
      load([{ ...purchase, grossBalance: 10, netBalance: 11 }]),
    ],
    [
      "an aggregate with a date",
      load([{ ...purchase, grossBalance: 1 }], { isAggregate: true }),
    ],
    [
      "an aggregate with no balance",
      load([{ amount: 1 }], { isAggregate: true }),
    ],
    [
      "two aggregate rows",
      load([{ netBalance: 1 }, { netBalance: 2 }], { isAggregate: true }),
    ],
  ])("refuses %s", (_name, input) => {
    expect(() => toOpeningRows(input, "LCA", 4)).toThrow(BadRequestException);
  });

  it("takes an integralisation date only where exemption depends on it", () => {
    const input = load([{ ...purchase, integralisationDate: "2025-01-11" }]);

    expect(toOpeningRows(input, "LCI", 4)[0].integralisationDate).toBe(
      "2025-01-11",
    );
    expect(() => toOpeningRows(input, "CDB", 4)).toThrow(BadRequestException);
  });
});

describe("openingTotals", () => {
  it("has no total while one row does not know the figure", () => {
    const rows = toOpeningRows(
      load([
        { ...purchase, netBalance: 1100.1 },
        { ...purchase, amount: 0.2 },
      ]),
      "CDB",
      4,
    );

    expect(openingTotals(rows, 4)).toEqual({
      count: 2,
      amount: 1000.2,
      grossBalance: null,
      netBalance: null,
    });
  });
});

describe("assertBalancesConsistent", () => {
  it("accepts a CRA sold above its curve and refuses the same on a CDB", () => {
    expect(() => assertBalancesConsistent(100, 110, "CRA")).not.toThrow();
    expect(() => assertBalancesConsistent(100, 110, "CDB")).toThrow();
  });
});
