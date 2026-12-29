'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { BrTitleEntriesState } from '@/hooks/useBrTitleEntries';
import type { BrEntryAction } from '@/lib/br-title-entries';
import type { Account } from '@/types/account';

/** The names the register already gives these actions. */
const REGISTER_ACTION: Partial<Record<BrEntryAction, string>> = {
  BUY: 'actionBuy',
  INTEREST: 'actionInterest',
  AMORTISATION: 'actionReturnOfCapital',
  REDEMPTION: 'actionRedeem',
  MATURITY: 'actionRedeem',
};

/** The titles' history inside the Transactions block; it moves no account money. */
export function BrTransactionEntries({
  state,
  accounts,
  heading,
}: {
  state: BrTitleEntriesState;
  accounts: readonly Account[];
  /** Shown when other transactions are listed above. */
  heading: boolean;
}) {
  const t = useTranslations('investments');
  const tb = useTranslations('brInvestments');
  const { formatDate } = useDateFormat();
  const { formatCurrency, formatQuantity } = useNumberFormat();
  const names = new Map(accounts.map((a) => [a.id, a.name]));

  if (state.failed) {
    return <p className="px-4 py-3 text-sm text-red-600 dark:text-red-400">{tb('entries.loadFailed')}</p>;
  }
  if (state.entries.length === 0) return null;

  const money = (value: number | null, currency: string) =>
    value === null ? '-' : formatCurrency(value, currency);

  return (
    <div>
      {heading && (
        <p className="px-3 sm:px-4 pt-4 pb-2 text-sm font-medium text-gray-700 dark:text-gray-300">
          {tb('entries.title')}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className={TABLE_CLASS}>
          <thead>
            <tr>
              <Th>{t('transactionList.dateColumn')}</Th>
              <Th>{t('transactionList.accountColumn')}</Th>
              <Th>{t('transactionList.actionColumn')}</Th>
              <Th>{t('transactionList.symbolColumn')}</Th>
              <Th align="right">{t('transactionList.sharesColumn')}</Th>
              <Th align="right">{t('transactionList.priceColumn')}</Th>
              <Th align="right">{t('transactionList.chargesColumn')}</Th>
              <Th align="right">{t('transactionList.totalColumn')}</Th>
            </tr>
          </thead>
          <tbody className={TABLE_BODY_CLASS}>
            {state.entries.map((entry) => (
              <tr key={entry.id} className={HOVER_ROW_ON_CARD}>
                <Td>{entry.date ? formatDate(entry.date) : '-'}</Td>
                <Td>{names.get(entry.accountId) ?? '-'}</Td>
                <Td>
                  {REGISTER_ACTION[entry.action]
                    ? t(`transactionList.${REGISTER_ACTION[entry.action]}`)
                    : tb(`entries.action.${entry.action}`)}
                </Td>
                <Td>
                  <Link
                    href="/br-investments/positions"
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {entry.name}
                  </Link>
                </Td>
                <Td align="right">{entry.quantity === null ? '-' : formatQuantity(entry.quantity)}</Td>
                <Td align="right">{money(entry.price, entry.currencyCode)}</Td>
                <Td align="right">{money(entry.charges, entry.currencyCode)}</Td>
                <Td align="right">{money(entry.total, entry.currencyCode)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
