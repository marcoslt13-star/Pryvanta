import { BrFlow, BrSeries } from "../br-investments/br-series";
import { InvestedFlowRow } from "./invested-capital-flow.util";
import { FlowSubtotalRow } from "./period-flow-fold.util";

/**
 * The Brazilian titles' money in and out, in the two row shapes the period
 * folds read, so both measures treat it as they treat any other investment.
 */

const ACTIONS: Record<BrFlow["kind"], string> = {
  in: "BUY",
  out: "SELL",
  income: "DIVIDEND",
};

const within = (series: BrSeries, after: string, through: string) =>
  series.flows.filter((flow) => flow.date > after && flow.date <= through);

export function brInvestedRows(
  series: BrSeries,
  after: string,
  through: string,
): InvestedFlowRow[] {
  return within(series, after, through).map((flow) => ({
    date: flow.date,
    currency: flow.currencyCode,
    action: ACTIONS[flow.kind],
    securityId: null,
    total: flow.amount,
    quantity: 0,
    price: null,
    commission: 0,
  }));
}

/** Across the portfolio's edge: money in is positive, money out negative. */
export function brExternalRows(
  series: BrSeries,
  after: string,
  through: string,
): FlowSubtotalRow[] {
  return within(series, after, through).map((flow) => ({
    date: flow.date,
    currency: flow.currencyCode,
    amount: flow.kind === "in" ? flow.amount : -flow.amount,
  }));
}
