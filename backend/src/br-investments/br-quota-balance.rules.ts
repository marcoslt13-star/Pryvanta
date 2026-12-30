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

/**
 * The balances of a fund's open purchases at one quota value. The net is known
 * only for a stock fund whose cost is known and no purchase is inside the IOF
 * period. `null` when a purchase has no quantity.
 */
export function quotaBalances(
  lots: readonly BrLot[],
  terms: BrTaxTerms,
  quotaValue: number,
  date: string,
): BrLotBalance[] | null {
  const open = lots.filter((lot) => !lot.closed);
  if (open.length === 0 || open.some((lot) => lot.quantity === null)) {
    return null;
  }
  const quantities = open.map((lot) => lot.quantity as number);
  const held = sumMoney(quantities, UNIT_PLACES);
  const grosses = quantities.map((q) => roundMoney(q * quotaValue));
  const cost = totalOf(open.map((lot) => lot.principal));
  const young = open.some(
    (lot) =>
      lot.applicationDate !== null &&
      daysBetweenYMD(lot.applicationDate, date) < BR_IOF_DAYS,
  );
  // Average cost: the gain is the position's, shared by quotas.
  const tax =
    isEquityFund(terms) && cost !== null && !young
      ? estimateEquityTax(sumMoney(grosses), cost)
      : null;
  return open.map((lot, index) => {
    const share =
      tax === null ? null : roundMoney((tax * quantities[index]) / held);
    return {
      applicationId: lot.id,
      grossBalance: grosses[index],
      netBalance: share === null ? null : roundMoney(grosses[index] - share),
      incomeTax: share,
    };
  });
}
