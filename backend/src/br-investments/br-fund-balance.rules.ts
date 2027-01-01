import { BrApplication } from "./entities/br-application.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation } from "./entities/br-valuation.entity";
import { totalOf } from "./br-ledger.rules";

/** One balance the user entered for a fund in an account, on one date. */
export interface BrFundBalance {
  assetId: string;
  accountId: string;
  valuationDate: string;
  /** `null` while a purchase of that date has none. */
  grossBalance: number | null;
  netBalance: number | null;
}

export interface BrBalanceSources {
  applications: readonly BrApplication[];
  valuations: readonly BrValuation[];
  events: readonly BrEvent[];
  loads: readonly BrOpeningLoad[];
}

/**
 * The balances entered on their own: not those a movement or an opening load
 * wrote, which carry that row's date and creation time and are changed through
 * it.
 */
export function enteredValuations(rows: BrBalanceSources): BrValuation[] {
  const applications = new Map(rows.applications.map((a) => [a.id, a]));
  const loads = new Map(rows.loads.map((load) => [load.id, load]));
  const sameWrite = (value: BrValuation, date: string, createdAt: Date) =>
    value.valuationDate === date &&
    value.createdAt.getTime() === createdAt.getTime();
  return rows.valuations.filter((value) => {
    const application = applications.get(value.applicationId);
    if (!application) return false;
    const load = application.loadId ? loads.get(application.loadId) : undefined;
    if (load && sameWrite(value, load.referenceDate, load.createdAt)) {
      return false;
    }
    return !rows.events.some(
      (event) =>
        event.assetId === application.assetId &&
        event.accountId === application.accountId &&
        sameWrite(value, event.tradeDate, event.createdAt),
    );
  });
}

/** The entered balances of the funds, one per title, account and date. */
export function fundBalanceList(
  rows: BrBalanceSources,
  fundAssetIds: ReadonlySet<string>,
): BrFundBalance[] {
  const applications = new Map(rows.applications.map((a) => [a.id, a]));
  const groups = new Map<string, BrValuation[]>();
  for (const value of enteredValuations(rows)) {
    const { assetId, accountId } = applications.get(value.applicationId)!;
    if (!fundAssetIds.has(assetId)) continue;
    const key = `${assetId}:${accountId}:${value.valuationDate}`;
    groups.set(key, [...(groups.get(key) ?? []), value]);
  }
  return [...groups.values()].map((values) => {
    const { assetId, accountId } = applications.get(values[0].applicationId)!;
    return {
      assetId,
      accountId,
      valuationDate: values[0].valuationDate,
      grossBalance: totalOf(values.map((v) => v.grossBalance)),
      netBalance: totalOf(values.map((v) => v.netBalance)),
    };
  });
}
