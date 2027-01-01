import { EntityManager } from "typeorm";
import { roundMoney } from "../common/round.util";
import { activeEvents, BrLot, replayLots } from "./br-ledger.rules";
import { BrRows, brValuesByAccount, loadBrRows } from "./br-market-value";

/**
 * The Brazilian titles as a day-by-day series: what they were worth, and the
 * money that went into and out of them (docs/specs/br-titles-in-charts.md).
 */

export interface BrDayTitle {
  assetId: string;
  accountId: string;
  name: string;
  currencyCode: string;
  /** `null`: held, with no usable gross balance. */
  value: number | null;
}

export interface BrFlow {
  accountId: string;
  date: string;
  currencyCode: string;
  kind: "in" | "out" | "income";
  amount: number;
}

export interface BrSeries {
  /** The first day any balance is known; `null` with no title. */
  firstDate: string | null;
  on(date: string): BrDayTitle[];
  flows: BrFlow[];
}

const INCOME = new Set(["INTEREST"]);
const RETURNS = new Set(["REDEMPTION", "MATURITY", "AMORTISATION"]);

export function lotsAsOf(rows: BrRows, date: string): BrLot[] {
  const until = (value: string | null) => !value || value <= date;
  return replayLots(
    rows.applications.filter((a) => until(a.applicationDate)),
    rows.events.filter((e) => until(e.tradeDate)),
    rows.allocations,
    rows.valuations.filter((v) => until(v.valuationDate)),
  );
}

export function buildBrSeries(rows: BrRows): BrSeries {
  const currencyOf = (assetId: string) =>
    rows.assets.get(assetId)?.currencyCode ?? "BRL";
  const balanceDates = [
    ...new Set(rows.valuations.map((v) => v.valuationDate)),
  ].sort();
  const changeDates = [
    ...new Set([
      ...balanceDates,
      ...rows.events.map((e) => e.tradeDate),
      ...rows.applications.flatMap((a) => a.applicationDate ?? []),
    ]),
  ].sort();

  const cache = new Map<string, BrDayTitle[]>();
  const on = (date: string): BrDayTitle[] => {
    let at: string | undefined;
    for (const change of changeDates) {
      if (change > date) break;
      at = change;
    }
    if (at === undefined) return [];
    let titles = cache.get(at);
    if (!titles) {
      titles = [...brValuesByAccount(rows, at)].flatMap(([accountId, value]) =>
        value.titles.map((title) => ({
          assetId: title.assetId,
          accountId,
          name: title.name,
          currencyCode: currencyOf(title.assetId),
          value: title.principal === null ? null : title.gross,
        })),
      );
      cache.set(at, titles);
    }
    return titles;
  };

  return {
    firstDate: balanceDates[0] ?? null,
    on,
    flows: brFlows(rows, balanceDates, currencyOf),
  };
}

function brFlows(
  rows: BrRows,
  balanceDates: readonly string[],
  currencyOf: (assetId: string) => string,
): BrFlow[] {
  const flows: BrFlow[] = [];
  const applications = new Map(rows.applications.map((a) => [a.id, a]));
  const push = (
    source: { accountId: string; assetId: string },
    date: string,
    kind: BrFlow["kind"],
    amount: number,
  ) => {
    if (amount === 0) return;
    flows.push({
      accountId: source.accountId,
      date,
      currencyCode: currencyOf(source.assetId),
      kind,
      amount,
    });
  };

  // Each purchase enters on the first day it has a value.
  const entered = new Set<string>();
  for (const date of balanceDates) {
    for (const lot of lotsAsOf(rows, date)) {
      if (entered.has(lot.id) || lot.closed) continue;
      if (lot.grossBalance === null || lot.principal === null) continue;
      const application = applications.get(lot.id);
      if (!application) continue;
      entered.add(lot.id);
      push(
        application,
        date,
        "in",
        lot.loadId ? lot.grossBalance : lot.principal,
      );
    }
  }

  for (const event of activeEvents(rows.events)) {
    const parts = rows.allocations.filter((p) => p.eventId === event.id);
    if (event.eventType === "FEE") {
      push(event, event.tradeDate, "in", event.gross);
      continue;
    }
    const income = INCOME.has(event.eventType);
    if (!income && !RETURNS.has(event.eventType)) continue;
    // A movement over purchases the series never showed moved nothing in it.
    const touched = parts.length
      ? parts.map((p) => p.applicationId)
      : rows.applications
          .filter(
            (a) =>
              a.assetId === event.assetId && a.accountId === event.accountId,
          )
          .map((a) => a.id);
    if (!touched.some((id) => entered.has(id))) continue;
    const closes = parts.length > 0 && parts.every((p) => p.closes);
    const date = closes
      ? event.tradeDate
      : balanceDates.find((d) => d >= event.tradeDate);
    if (!date) continue;
    const net = roundMoney(
      event.gross - event.incomeTax - event.iof - event.fees,
    );
    push(event, date, income ? "income" : "out", net);
  }
  return flows;
}

export async function loadBrSeries(
  m: EntityManager,
  userId: string,
  accountIds: string[],
): Promise<BrSeries> {
  return buildBrSeries(await loadBrRows(m, userId, accountIds));
}
