import type { TransactionFilters } from '@/components/investments/InvestmentTransactionList';

/**
 * How many filters are narrowing a brokerage register: the number on the
 * Filter button's badge. A blank search narrows nothing.
 */
export function countActiveBrokerageFilters(filters: TransactionFilters | undefined): number {
  if (!filters) return 0;
  return (
    (filters.securityIds?.length ? 1 : 0) +
    (filters.action ? 1 : 0) +
    (filters.search?.trim() ? 1 : 0) +
    (filters.startDate ? 1 : 0) +
    (filters.endDate ? 1 : 0) +
    (filters.needsChargeReview ? 1 : 0)
  );
}
