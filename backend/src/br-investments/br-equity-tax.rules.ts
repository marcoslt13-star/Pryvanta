import { roundMoney } from "../common/round.util";
import { BrAsset } from "./entities/br-asset.entity";

/**
 * A stock fund without come-cotas is taxed at 15% of the gain over the average
 * cost, at redemption only. No other product's tax is estimated: unknown stays
 * unknown (INV-BR-003).
 */
const EQUITY_FUND_RATE = 0.15;
/** IOF reaches a redemption younger than this, and it is not estimated. */
export const BR_IOF_DAYS = 30;

export type BrTaxTerms = Pick<BrAsset, "product" | "taxRegime" | "comeCotas">;

export function isEquityFund(terms: BrTaxTerms): boolean {
  return (
    terms.product === "FUND" &&
    terms.taxRegime === "EQUITY" &&
    terms.comeCotas !== "SUBJECT"
  );
}

export function estimateEquityTax(gross: number, cost: number): number {
  return roundMoney(Math.max(0, gross - cost) * EQUITY_FUND_RATE, 2);
}
