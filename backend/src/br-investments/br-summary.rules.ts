import { roundMoney, sumMoney } from "../common/round.util";
import { activeEvents, BrLot, netOf, totalOf } from "./br-ledger.rules";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";

const DAY = 86_400_000;
/** Below this a yearly rate says more about noise than about the title. */
const MIN_DAYS_FOR_YEARLY = 90;

export interface Flow {
  date: string;
  amount: number;
}

export interface BrSummary {
  invested: number | null;
  principal: number | null;
  netBalance: number | null;
  grossBalance: number | null;
  received: number | null;
  taxes: number;
  fees: number;
  /** What the institution would still take on a redemption today. */
  onRedemption: number | null;
  grossProfit: number | null;
  netProfit: number | null;
  totalPercent: number | null;
  yearlyPercent: number | null;
  /** Why the net profit is unknown. */
  missing: "amount" | "netBalance" | null;
}

/** Internal rate of return over dated flows, per year; `null` if undefined. */
export function yearlyRate(flows: readonly Flow[]): number | null {
  const dates = flows.map((flow) => flow.date).sort();
  if (dates.length === 0) return null;
  const start = Date.parse(dates[0]);
  const end = Date.parse(dates[dates.length - 1]);
  if ((end - start) / DAY < MIN_DAYS_FOR_YEARLY) return null;
  const value = (rate: number) =>
    flows.reduce(
      (sum, flow) =>
        sum +
        flow.amount /
          Math.pow(1 + rate, (Date.parse(flow.date) - start) / DAY / 365),
      0,
    );
  let low = -0.95;
  let high = 5;
  if (value(low) * value(high) > 0) return null;
  for (let step = 0; step < 80; step++) {
    const middle = (low + high) / 2;
    if (value(low) * value(middle) <= 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

/**
 * Specification 12.1 for one title in one account, and the dated flows its
 * yearly rate is taken over (`null` while anything is unknown).
 */
export function summarize(
  lots: readonly BrLot[],
  events: readonly BrEvent[],
  loads: readonly BrOpeningLoad[],
): { summary: BrSummary; flows: Flow[] | null } {
  const active = activeEvents(events);
  const open = lots.filter((lot) => !lot.closed);
  const liveLoads = loads.filter((load) =>
    lots.some((lot) => lot.loadId === load.id),
  );
  const priorInterest = liveLoads.map((load) => ({
    date: load.referenceDate,
    amount: load.interestReceived ?? 0,
  }));
  // A purchase's money is in its cost; a quota cancellation moves none.
  const cashFlows = active
    .filter((e) => e.eventType !== "BUY" && e.eventType !== "COME_COTAS")
    .map((e) => ({ date: e.tradeDate, amount: netOf(e) }));
  const receipts = active.filter(
    (e) => e.eventType !== "BUY" && e.eventType !== "FEE",
  );
  const feesApart = sumMoney(
    active.filter((e) => e.eventType === "FEE").map((e) => e.fees),
  );

  const invested = totalOf(lots.map((lot) => lot.cost));
  const costs = sumMoney(lots.map((lot) => lot.purchaseCosts));
  const netBalance = totalOf(
    open.map((lot) => (lot.stale ? null : lot.netBalance)),
  );
  const grossBalance = totalOf(
    open.map((lot) => (lot.stale ? null : lot.grossBalance)),
  );
  const received = sumMoney([
    ...receipts
      .filter((e) => e.eventType !== "COME_COTAS")
      .map((e) => netOf(e)),
    ...priorInterest.map((flow) => flow.amount),
  ]);
  const taxes = sumMoney(active.flatMap((e) => [e.incomeTax, e.iof]));
  const fees = sumMoney([
    costs,
    ...active.filter((e) => e.eventType !== "BUY").map((e) => e.fees),
  ]);
  const netProfit =
    invested === null || netBalance === null
      ? null
      : roundMoney(received + netBalance - invested - costs - feesApart);
  const onRedemption =
    grossBalance === null || netBalance === null
      ? null
      : roundMoney(grossBalance - netBalance);
  const grossProfit =
    netProfit === null || onRedemption === null
      ? null
      : sumMoney([netProfit, taxes, fees, onRedemption]);

  let flows: Flow[] | null = null;
  if (netProfit !== null && lots.every((lot) => lot.applicationDate !== null)) {
    flows = [
      ...lots.map((lot) => ({
        date: lot.applicationDate as string,
        amount: -((lot.cost as number) + lot.purchaseCosts),
      })),
      ...cashFlows,
      ...priorInterest.filter((flow) => flow.amount > 0),
      ...open.map((lot) => ({
        date: lot.balanceDate as string,
        amount: lot.netBalance as number,
      })),
    ];
  }
  const rate = flows ? yearlyRate(flows) : null;
  return {
    flows,
    summary: {
      invested,
      principal: totalOf(open.map((lot) => lot.principal)),
      netBalance,
      grossBalance,
      received,
      taxes,
      fees,
      onRedemption,
      grossProfit,
      netProfit,
      totalPercent:
        netProfit === null || !invested ? null : netProfit / invested,
      yearlyPercent: rate,
      missing:
        netProfit !== null ? null : invested === null ? "amount" : "netBalance",
    },
  };
}
