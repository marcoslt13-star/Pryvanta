import { EntityManager, In } from "typeorm";
import { sumMoney } from "../common/round.util";
import { BrLot, replayLots, totalOf } from "./br-ledger.rules";
import { summarize } from "./br-summary.rules";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation } from "./entities/br-valuation.entity";

/**
 * What the Brazilian titles are worth to the rest of the application: the
 * gross balance of the statement is the market value, the net balance is shown
 * beside it, and the difference is what the institution would discount.
 * An account holds these or international holdings, never both (INV-BR-004).
 */

const PLACES = 4;

export interface BrRows {
  applications: BrApplication[];
  events: BrEvent[];
  allocations: BrEventAllocation[];
  valuations: BrValuation[];
  loads: BrOpeningLoad[];
  assets: Map<string, BrTitleTerms>;
}

export type BrTitleTerms = Pick<
  BrAsset,
  | "name"
  | "product"
  | "rateForm"
  | "contractedRate"
  | "maturityDate"
  | "currencyCode"
  | "issueDate"
>;

export interface BrTitleValue extends Omit<
  BrTitleTerms,
  "product" | "currencyCode" | "issueDate"
> {
  product: BrAsset["product"] | null;
  assetId: string;
  /** `null`: a purchase of the title has no gross balance. */
  gross: number | null;
  net: number | null;
  principal: number | null;
  balanceDate: string | null;
  /** First purchase date; `null` when a purchase has none. */
  since: string | null;
  /** Specification 12.1; every figure here is `null` while one part is unknown. */
  invested: number | null;
  received: number | null;
  netProfit: number | null;
  /** Fractions: 0.1 is 10%. */
  totalPercent: number | null;
  yearlyPercent: number | null;
}

export interface BrAccountValue {
  titles: BrTitleValue[];
  /** Over the titles with both a gross balance and a cost. */
  value: number;
  cost: number;
  /** Cost of the titles left out of `value` for having no gross balance. */
  unpricedCost: number;
  unpricedCount: number;
}

export async function loadBrRows(
  m: EntityManager,
  userId: string,
  accountIds: string[],
): Promise<BrRows> {
  const empty: BrRows = {
    applications: [],
    events: [],
    allocations: [],
    valuations: [],
    loads: [],
    assets: new Map(),
  };
  if (accountIds.length === 0) return empty;
  const applications = await m
    .getRepository(BrApplication)
    .find({ where: { userId, accountId: In(accountIds) } });
  if (applications.length === 0) return empty;
  const ids = applications.map((row) => row.id);
  const events = await m
    .getRepository(BrEvent)
    .find({ where: { userId, accountId: In(accountIds) } });
  const allocations = await m
    .getRepository(BrEventAllocation)
    .find({ where: { userId, applicationId: In(ids) } });
  const valuations = await m
    .getRepository(BrValuation)
    .find({ where: { userId, applicationId: In(ids) } });
  const loads = await m.getRepository(BrOpeningLoad).find({
    where: { userId, accountId: In(accountIds) },
  });
  const assets = await m.getRepository(BrAsset).find({
    where: { userId, id: In(applications.map((row) => row.assetId)) },
  });
  return {
    applications,
    events,
    allocations,
    valuations,
    loads,
    assets: new Map(assets.map((asset) => [asset.id, asset])),
  };
}

/** The first day any balance is known: history starts there, not before. */
export function firstBrBalanceDate(rows: BrRows): string | null {
  return rows.valuations.map((v) => v.valuationDate).sort()[0] ?? null;
}

/**
 * Each account's titles. With `asOf`, only what was bought, moved and informed
 * by that day; a purchase with no balance yet is left out of the past, which
 * is not the same as being worth nothing today.
 */
export function brValuesByAccount(
  rows: BrRows,
  asOf?: string,
): Map<string, BrAccountValue> {
  const until = (date: string | null) => !asOf || !date || date <= asOf;
  const valuations = rows.valuations.filter((v) => until(v.valuationDate));
  const lots = replayLots(
    rows.applications.filter((a) => until(a.applicationDate)),
    rows.events.filter((e) => until(e.tradeDate)),
    rows.allocations,
    valuations,
  );
  const byId = new Map(rows.applications.map((a) => [a.id, a]));
  const grouped = new Map<string, Map<string, BrLot[]>>();
  for (const lot of lots) {
    if (asOf && !lot.closed && lot.balanceDate === null) continue;
    const application = byId.get(lot.id);
    if (!application) continue;
    const titles =
      grouped.get(application.accountId) ?? new Map<string, BrLot[]>();
    titles.set(application.assetId, [
      ...(titles.get(application.assetId) ?? []),
      lot,
    ]);
    grouped.set(application.accountId, titles);
  }

  return new Map(
    [...grouped].flatMap(([accountId, titles]) => {
      const values: BrTitleValue[] = [...titles].flatMap(([assetId, all]) => {
        const held = all.filter((lot) => !lot.closed);
        // A title with nothing left is no longer a position.
        if (held.length === 0) return [];
        const mine = (row: { assetId: string; accountId: string }) =>
          row.assetId === assetId && row.accountId === accountId;
        const { summary } = summarize(
          all,
          rows.events.filter((e) => mine(e) && until(e.tradeDate)),
          rows.loads.filter(mine),
        );
        const terms = rows.assets.get(assetId);
        const dates = all.map((lot) => lot.applicationDate);
        return [
          {
            assetId,
            name: terms?.name ?? "",
            rateForm: terms?.rateForm ?? null,
            product: terms?.product ?? null,
            contractedRate: terms?.contractedRate ?? null,
            maturityDate: terms?.maturityDate ?? null,
            gross: totalOf(held.map((lot) => lot.grossBalance)),
            net: totalOf(held.map((lot) => lot.netBalance)),
            principal: totalOf(held.map((lot) => lot.principal)),
            balanceDate:
              held
                .map((lot) => lot.balanceDate)
                .filter((date): date is string => date !== null)
                .sort()
                .pop() ?? null,
            since: dates.includes(null) ? null : (dates.sort()[0] ?? null),
            invested: summary.invested,
            received: summary.received,
            netProfit: summary.netProfit,
            totalPercent: summary.totalPercent,
            yearlyPercent: summary.yearlyPercent,
          },
        ];
      });
      if (values.length === 0) return [];
      const priced = values.filter(
        (t) => t.gross !== null && t.principal !== null,
      );
      const sum = (parts: number[]) => sumMoney(parts, PLACES);
      const account: [string, BrAccountValue] = [
        accountId,
        {
          titles: values,
          value: sum(priced.map((t) => t.gross as number)),
          cost: sum(priced.map((t) => t.principal as number)),
          unpricedCost: sum(
            values
              .filter((t) => !priced.includes(t))
              .flatMap((t) => (t.principal === null ? [] : [t.principal])),
          ),
          unpricedCount: values.length - priced.length,
        },
      ];
      return [account];
    }),
  );
}
