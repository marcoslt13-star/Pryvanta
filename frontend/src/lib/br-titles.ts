import { sumMoney } from '@/lib/format';
import type { BrTitleValue } from '@/types/investment';

export interface BrTitlesTotals {
  /** Each sum is over the titles that have the figure; `*Without` names the rest. */
  net: number;
  taxes: number;
  netWithout: string[];
  profit: number;
  /** A fraction; `null` when no title has a net profit. */
  profitPercent: number | null;
  profitWithout: string[];
}

/** One account's titles folded for its header and total row, in its currency. */
export function brTitlesTotals(titles: readonly BrTitleValue[], places: number): BrTitlesTotals {
  const withNet = titles.filter((t) => t.net !== null && t.gross !== null);
  const withProfit = titles.filter((t) => t.netProfit !== null && t.invested !== null);
  const profit = sumMoney(withProfit.map((t) => t.netProfit as number), places);
  const invested = sumMoney(withProfit.map((t) => t.invested as number), places);
  return {
    net: sumMoney(withNet.map((t) => t.net as number), places),
    taxes: sumMoney(
      withNet.flatMap((t) => [t.gross as number, -(t.net as number)]),
      places,
    ),
    netWithout: titles.filter((t) => !withNet.includes(t)).map((t) => t.name),
    profit,
    profitPercent: invested > 0 ? profit / invested : null,
    profitWithout: titles.filter((t) => !withProfit.includes(t)).map((t) => t.name),
  };
}
