'use client';

import { useTranslations } from 'next-intl';

interface OverLimitNoticeProps {
  /** Opens the account's edit form, where its limit is; omitted where the account cannot be edited here. */
  onEditLimit?: () => void;
}

/**
 * Shown under a negative available credit (INV-CREDIT-001, spec section 6).
 * The figure itself stays negative, never clamped to zero; this says the two
 * things it can mean: the card is over the limit recorded for it, or that
 * limit is out of date (a bank that raised it and an account not edited).
 */
export function OverLimitNotice({ onEditLimit }: OverLimitNoticeProps) {
  const t = useTranslations('accountDetail-creditCard');
  return (
    <div
      role="status"
      className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg p-3 text-sm text-amber-800 dark:text-amber-200"
    >
      <p>{t('overLimit.body')}</p>
      {onEditLimit && (
        <button
          type="button"
          onClick={onEditLimit}
          className="mt-1 font-medium underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded"
        >
          {t('overLimit.editLimit')}
        </button>
      )}
    </div>
  );
}
