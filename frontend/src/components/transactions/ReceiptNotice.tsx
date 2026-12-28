'use client';

import { useTranslations } from 'next-intl';
import type { ReceiptReading } from '@/lib/receipts';

/** What the reader must check on a form filled from a receipt. */
export function ReceiptNotice({ reading }: { reading: ReceiptReading }) {
  const t = useTranslations('transactions.receipt.notice');
  return (
    <div
      role="status"
      className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100"
    >
      <p className="font-medium">{t('check')}</p>
      <ul className="list-inside list-disc">
        {!reading.date && <li>{t('noDate')}</li>}
        {!reading.merchantName && <li>{t('noMerchant')}</li>}
        {!reading.currencyCode && <li>{t('noCurrency')}</li>}
        {!reading.accountId && (
          <li>{reading.cardLast4 ? t('unknownCard', { card: reading.cardLast4 }) : t('noAccount')}</li>
        )}
        {reading.possibleDuplicate && <li>{t('duplicate')}</li>}
      </ul>
    </div>
  );
}
