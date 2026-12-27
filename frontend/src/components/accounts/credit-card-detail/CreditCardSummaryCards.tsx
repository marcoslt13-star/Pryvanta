'use client';

import { useTranslations } from 'next-intl';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import {
  availableCreditOf,
  creditUtilizationPercentOf,
  utilizationColour,
} from '@/lib/credit-utilization';
import { OverLimitNotice } from '@/components/accounts/shared/OverLimitNotice';
import {
  SummaryCardGrid,
  SummaryCardItem,
  summaryGridClass,
} from '@/components/accounts/shared/SummaryCardGrid';
import { clamp } from '@/lib/clamp';
import { UnknownAmount } from '@/components/ui/UnknownAmount';
import type { Account } from '@/types/account';

interface CreditCardSummaryCardsProps {
  account: Account;
  /** Opens the account's edit form, offered beside a negative available credit. */
  onEditLimit?: () => void;
}

/** Key figures for a credit card: balance, limit, available, utilization, rate. */
export function CreditCardSummaryCards({ account, onEditLimit }: CreditCardSummaryCardsProps) {
  const t = useTranslations('accountDetail-creditCard');
  const { formatCurrency, formatPercent, formatPercentTrimmed } = useNumberFormat();
  const currency = account.currencyCode;

  const balanceOwed = Math.abs(Number(account.currentBalance) || 0);
  const limit = Number(account.creditLimit) || 0;
  const hasLimit = limit > 0;
  // The server's figure, which counts the installments still to come, signed:
  // over the limit reads negative, never zero (INV-CREDIT-001).
  const available = hasLimit ? availableCreditOf(account) : null;
  const utilizationPercent = hasLimit ? creditUtilizationPercentOf(account) : null;
  const pending = account.pendingInstallmentsTotal;

  const cards: SummaryCardItem[] = [
    {
      label: t('summary.currentBalance'),
      value: formatCurrency(balanceOwed, currency),
      valueClass: 'text-red-600 dark:text-red-400',
    },
    {
      label: t('summary.creditLimit'),
      value: hasLimit ? formatCurrency(limit, currency) : t('summary.notSet'),
    },
    {
      label: t('summary.availableCredit'),
      value: !hasLimit ? (
        t('summary.notSet')
      ) : available === null ? (
        <UnknownAmount reasonText={t('summary.availableUnknown')} />
      ) : (
        formatCurrency(available, currency)
      ),
      valueClass:
        available === null
          ? undefined
          : available < 0
            ? 'text-red-600 dark:text-red-400'
            : 'text-green-600 dark:text-green-400',
      note:
        available !== null && typeof pending === 'number' && pending !== 0 ? (
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {t('summary.pendingInstallmentsNote', {
              amount: formatCurrency(Math.abs(pending), currency),
            })}
          </p>
        ) : undefined,
    },
    {
      label: t('summary.interestRate'),
      value: account.interestRate != null ? `${formatPercentTrimmed(account.interestRate)}` : t('summary.notSet'),
    },
  ];

  if (utilizationPercent !== null) {
    cards.push({
      label: t('summary.utilization'),
      value: (
        <span style={{ color: utilizationColour(utilizationPercent) }}>
          {formatPercent(utilizationPercent, 1)}
        </span>
      ),
      note: (
        <div className="mt-2 h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{
              width: `${clamp(utilizationPercent, 0, 100)}%`,
              backgroundColor: utilizationColour(utilizationPercent),
            }}
          />
        </div>
      ),
    });
  }

  return (
    <div className="space-y-3">
      <SummaryCardGrid cards={cards} className={summaryGridClass(cards.length)} />
      {available !== null && available < 0 && <OverLimitNotice onEditLimit={onEditLimit} />}
    </div>
  );
}
