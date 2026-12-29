import { roundMoney, sumMoney } from "../common/round.util";
import { BrApplication } from "./entities/br-application.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrValuation } from "./entities/br-valuation.entity";

/** Quantities and quotas keep eight places. */
export const UNIT_PLACES = 8;

export interface BrLot {
  id: string;
  loadId: string | null;
  applicationDate: string | null;
  integralisationDate: string | null;
  createdAt: Date;
  cost: number | null;
  purchaseCosts: number;
  principal: number | null;
  quantity: number | null;
  closed: boolean;
  grossBalance: number | null;
  netBalance: number | null;
  balanceDate: string | null;
  /** A later movement changed the position the balance describes. */
  stale: boolean;
}

/** The movements that count: neither a reversal nor reversed by one. */
export function activeEvents(events: readonly BrEvent[]): BrEvent[] {
  const reversed = new Set(events.map((event) => event.reversedEventId));
  return events.filter(
    (event) => event.eventType !== "REVERSAL" && !reversed.has(event.id),
  );
}

const CHANGES_BALANCE = new Set([
  "INTEREST",
  "AMORTISATION",
  "REDEMPTION",
  "MATURITY",
  "COME_COTAS",
]);

/** The purchases of one title in one account, replayed from its movements. */
export function replayLots(
  applications: readonly BrApplication[],
  events: readonly BrEvent[],
  allocations: readonly BrEventAllocation[],
  valuations: readonly BrValuation[],
): BrLot[] {
  const active = activeEvents(events);
  const activeIds = new Set(active.map((event) => event.id));
  // A purchase whose BUY was reversed never happened.
  const voided = new Set(
    events
      .filter((e) => e.eventType === "BUY" && !activeIds.has(e.id))
      .map((e) => e.applicationId),
  );
  return applications
    .filter((application) => !voided.has(application.id))
    .map((application) => {
      let principal = application.amount;
      let quantity = application.quantity;
      let closed = false;
      for (const part of allocations) {
        if (part.applicationId !== application.id) continue;
        if (!activeIds.has(part.eventId)) continue;
        if (principal !== null && part.principal !== null) {
          principal = roundMoney(principal - part.principal);
        }
        if (quantity !== null && part.quantity !== null) {
          quantity = roundMoney(quantity - part.quantity, UNIT_PLACES);
        }
        closed = closed || part.closes;
      }
      const balances = valuations
        .filter((v) => v.applicationId === application.id)
        .sort((a, b) => a.valuationDate.localeCompare(b.valuationDate));
      const value: BrValuation | undefined = balances[balances.length - 1];
      const stale =
        value !== undefined &&
        active.some(
          (event) =>
            CHANGES_BALANCE.has(event.eventType) &&
            (event.tradeDate > value.valuationDate ||
              (event.tradeDate === value.valuationDate &&
                event.createdAt > value.createdAt)),
        );
      return {
        id: application.id,
        loadId: application.loadId,
        applicationDate: application.applicationDate,
        integralisationDate: application.integralisationDate,
        createdAt: application.createdAt,
        cost: application.amount,
        purchaseCosts: application.purchaseCosts ?? 0,
        principal: closed ? 0 : principal,
        quantity: closed ? 0 : quantity,
        closed,
        grossBalance: closed ? 0 : (value?.grossBalance ?? null),
        netBalance: closed ? 0 : (value?.netBalance ?? null),
        balanceDate: value?.valuationDate ?? null,
        stale: !closed && stale,
      };
    });
}

/** `null` as soon as one part is unknown. */
export function totalOf(
  values: readonly (number | null)[],
  decimals = 4,
): number | null {
  const known = values.filter((value) => value !== null);
  return known.length === values.length ? sumMoney(known, decimals) : null;
}

export function netOf(event: {
  gross: number;
  incomeTax: number;
  iof: number;
  fees: number;
}): number {
  return roundMoney(event.gross - event.incomeTax - event.iof - event.fees);
}
