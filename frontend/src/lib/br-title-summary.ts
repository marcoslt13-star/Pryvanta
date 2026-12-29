import { sumMoney } from '@/lib/format';
import type { BrAsset } from '@/types/br-asset';
import type { BrPortfolioTitle } from '@/types/br-position';

/** One registered title as its list shows it. `null` is unknown, never zero. */
export interface BrTitleSummary {
  asset: BrAsset;
  quantity: number | null;
  value: number | null;
  isActive: boolean;
}

/** Null as soon as one part is unknown. */
function totalOf(values: readonly (number | null)[], places: number): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length === values.length ? sumMoney(known, places) : null;
}

/**
 * Folds the server's figures, one per title and account, into one per title.
 * A title is inactive once matured or once nothing of it is left. With no
 * portfolio (`null`) the figures are unknown.
 */
export function brTitleSummaries(
  assets: readonly BrAsset[],
  titles: readonly BrPortfolioTitle[] | null,
  today: string,
): BrTitleSummary[] {
  return assets.map((asset) => {
    const matured = !!asset.maturityDate && asset.maturityDate < today;
    if (titles === null) return { asset, quantity: null, value: null, isActive: !matured };
    const mine = titles.filter((title) => title.assetId === asset.id);
    const lots = mine.flatMap((title) => title.lots);
    const open = lots.filter((lot) => !lot.closed);
    const redeemed = lots.length > 0 && open.length === 0;
    return {
      asset,
      quantity: open.length > 0 ? totalOf(open.map((lot) => lot.quantity), 8) : redeemed ? 0 : null,
      // Every account of a title uses the title's currency, so they add up.
      value: totalOf(
        mine.map((title) => title.summary.grossBalance),
        4,
      ),
      isActive: !matured && !redeemed,
    };
  });
}
