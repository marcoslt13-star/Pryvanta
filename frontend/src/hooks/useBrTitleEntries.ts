import { useEffect, useState } from 'react';
import type { TransactionFilters } from '@/components/investments/InvestmentTransactionList';
import { countActiveBrokerageFilters } from '@/lib/brokerage-filters';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { brTitleEntries, type BrTitleEntry } from '@/lib/br-title-entries';
import { usePreferencesStore } from '@/store/preferencesStore';

export interface BrTitleEntriesState {
  entries: BrTitleEntry[];
  failed: boolean;
}

export const NO_BR_TITLES: BrTitleEntriesState = { entries: [], failed: false };

/**
 * The Brazilian titles' entries of the given accounts (`[]` is every account).
 * `undefined`, or the market turned off, reads nothing.
 */
export function useBrTitleEntries(
  accountIds: readonly string[] | undefined,
  /** Changes when the page wrote something, so the entries are read again. */
  reloadKey?: number,
): BrTitleEntriesState {
  const enabled = usePreferencesStore((s) => s.preferences?.brazilMarketEnabled === true);
  const wanted = enabled && accountIds !== undefined;
  const [read, setRead] = useState<BrTitleEntriesState>(NO_BR_TITLES);

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    Promise.all([brPositionsApi.getAll(), brPositionsApi.getPortfolio(), brAssetsApi.getAll()])
      .then(([positions, portfolio, assets]) => {
        if (current) setRead({ entries: brTitleEntries(positions, portfolio.events, assets, portfolio.balances), failed: false });
      })
      .catch(() => {
        if (current) setRead({ entries: [], failed: true });
      });
    return () => {
      current = false;
    };
  }, [wanted, reloadKey]);

  if (!wanted) return NO_BR_TITLES;
  if (accountIds.length === 0) return read;
  return { ...read, entries: read.entries.filter((entry) => accountIds.includes(entry.accountId)) };
}

/** The entries a register lists beside its transactions: none while filtered. */
export function countListedTitles(
  titles: BrTitleEntriesState,
  filters: TransactionFilters | undefined,
): number {
  return countActiveBrokerageFilters(filters) > 0 ? 0 : titles.entries.length;
}
