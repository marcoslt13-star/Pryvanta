import { roundMoney, sumMoney } from "../common/round.util";
import { daysBetweenYMD } from "../common/date-utils";
import {
  BR_IOF_DAYS,
  BrTaxTerms,
  estimateEquityTax,
  isEquityFund,
} from "./br-equity-tax.rules";
import { BrLot, totalOf, UNIT_PLACES } from "./br-ledger.rules";

export interface BrLotBalance {
  applicationId: string;
  grossBalance: number;
  netBalance: number | null;
  incomeTax: number | null;
}

/** The totals copied from the statement; a missing one is worked out. */
export interface BrStatedTotals {
  gross?: number | null;
  net?: number | null;
}

/** Shares a total by weight; the last part takes the cents, so it adds up. */
function shareOut(total: number, weights: readonly number[]): number[] {
  const held = sumMoney([...weights], UNIT_PLACES);
  const parts = weights
    .slice(0, -1)
    .map((weight) => roundMoney((total * weight) / held, 2));
  return [...parts, roundMoney(total - sumMoney(parts))];
}

/**
 * The balances of a fund's open purchases at one quota value. A stated total is
 * used as it is. A net not stated is known only for a stock fund whose cost is
 * known and no purchase is inside the IOF period. `null` when a purchase has no
 * quantity.
 */
export function quotaBalances(
  lots: readonly BrLot[],
  terms: BrTaxTerms,
  quotaValue: number,
  date: string,
  stated: BrStatedTotals = {},
): BrLotBalance[] | null {
  const open = lots.filter((lot) => !lot.closed);
  if (open.length === 0 || open.some((lot) => lot.quantity === null)) {
    return null;
  }
  const quantities = open.map((lot) => lot.quantity as number);
  const held = sumMoney(quantities, UNIT_PLACES);
  const grosses =
    stated.gross == null
      ? quantities.map((q) => roundMoney(q * quotaValue))
      : shareOut(roundMoney(stated.gross), quantities);
  const nets =
    stated.net == null ? null : shareOut(roundMoney(stated.net), quantities);
  const cost = totalOf(open.map((lot) => lot.principal));
  const young = open.some(
    (lot) =>
      lot.applicationDate !== null &&
      daysBetweenYMD(lot.applicationDate, date) < BR_IOF_DAYS,
  );
  // Average cost: the gain is the position's, shared by quotas.
  const tax =
    nets === null && isEquityFund(terms) && cost !== null && !young
      ? estimateEquityTax(sumMoney(grosses), cost)
      : null;
  return open.map((lot, index) => {
    const share =
      tax === null ? null : roundMoney((tax * quantities[index]) / held);
    return {
      applicationId: lot.id,
      grossBalance: grosses[index],
      netBalance:
        nets !== null
          ? nets[index]
          : share === null
            ? null
            : roundMoney(grosses[index] - share),
      incomeTax: share,
    };
  });
}
