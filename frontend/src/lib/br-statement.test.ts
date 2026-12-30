import { describe, expect, it } from "vitest";
import {
  brStatementLayout,
  derivedBalance,
  withDerivedBalance,
} from "./br-statement";

describe("derivedBalance", () => {
  it("works out the net of a fund from the gross and its charges", () => {
    const values = { grossBalance: 10061.02, incomeTax: 8.78, iof: 21.96 };
    expect(derivedBalance(brStatementLayout("FUND"), values, 2)).toBe(10030.28);
  });

  it("works out the gross of the Treasury from the net", () => {
    const values = {
      netBalance: 62391.37,
      incomeTax: 2239.24,
      iof: 0,
      custodyFee: 275.55,
    };
    expect(derivedBalance(brStatementLayout("TESOURO_DIRETO"), values, 2)).toBe(
      64906.16,
    );
  });

  it("never treats a missing charge as zero", () => {
    const values = { grossBalance: 100, netBalance: 90, incomeTax: 5 };
    expect(derivedBalance(brStatementLayout("CDB"), values, 2)).toBeUndefined();
    expect(withDerivedBalance(brStatementLayout("CDB"), values, 2)).toEqual(
      values,
    );
  });

  it("leaves both balances of a CRA as typed", () => {
    const values = { grossBalance: 31670.41, netBalance: 27269.5 };
    expect(withDerivedBalance(brStatementLayout("CRA"), values, 2)).toEqual(
      values,
    );
  });
});
