'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { NumericInput } from '@/components/ui/NumericInput';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useDateFormat } from '@/hooks/useDateFormat';
import { entryDecimalPlaces, getCurrencySymbol } from '@/lib/format';
import { INSTALLMENT_MAX_COUNT, type InstallmentFieldState } from '@/lib/installments';
import type { InstallmentPlan } from '@/hooks/useInstallmentPlan';

interface InstallmentFieldsProps {
  /** Where the field stands (`installmentFieldState`); never `hidden` here. */
  state: Exclude<InstallmentFieldState, 'hidden'>;
  /** The card the purchase is on. */
  accountId: string;
  currencyCode: string;
  /** The entry's amount as typed and signed by its category. */
  amount: number | undefined;
  count: number;
  onCountChange: (count: number) => void;
  plan: InstallmentPlan;
  /** Set on a card that charges every N days. */
  intervalDays: number | null;
  /** The first charge date as entered; empty for the purchase date. */
  firstChargeDate: string;
  onFirstChargeDateChange: (date: string) => void;
  purchaseDate: string;
}

/**
 * The "Number of installments" field of a new card entry, right below its
 * amount, always shown there: 1 is a single purchase, the default. Past 1 it
 * shows the plan (spec section 10): a summary, the editable list seeded from
 * the preview and the running sum against the total.
 * The form's Confirm stays disabled while the sum differs
 * (`plan.confirmable`), and while the amount is not an expense, which the
 * field then says. A foreign-currency entry gets a line saying why there is
 * no field; a card without its closing or due day gets it disabled, naming
 * the setting.
 */
export function InstallmentFields({
  state,
  accountId,
  currencyCode,
  amount,
  count,
  onCountChange,
  plan,
  intervalDays,
  firstChargeDate,
  onFirstChargeDateChange,
  purchaseDate,
}: InstallmentFieldsProps) {
  const t = useTranslations('transactions');
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const decimals = entryDecimalPlaces(currencyCode);
  const symbol = getCurrencySymbol(currencyCode);
  const statementDaysMissing = state === 'disabled';
  const splitting = !statementDaysMissing && count > 1;
  const notAPurchase = splitting && amount !== undefined && amount !== 0 && !(amount < 0);

  if (state === 'foreign') {
    return (
      <p className="ui-entry-installments text-sm text-gray-600 dark:text-gray-400">
        {t('form.installments.foreignUnsupported', { currency: currencyCode })}
      </p>
    );
  }

  return (
    <div className="ui-entry-installments space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <NumericInput
          label={t('form.installments.count')}
          value={count}
          decimalPlaces={0}
          min={1}
          max={INSTALLMENT_MAX_COUNT}
          maxLength={2}
          inputMode="numeric"
          disabled={statementDaysMissing}
          onChange={(value) => onCountChange(value === undefined ? 1 : value)}
        />
        {intervalDays !== null && splitting && (
          <DateInput
            label={t('form.installments.firstCharge')}
            value={firstChargeDate || purchaseDate}
            onDateChange={onFirstChargeDateChange}
          />
        )}
      </div>
      {statementDaysMissing && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          {t.rich('form.installments.statementDaysMissing', {
            link: (chunks) => (
              <Link href={`/accounts/${accountId}`} className="underline hover:no-underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      {splitting && <p className="text-sm text-gray-600 dark:text-gray-400">{t('form.installments.help')}</p>}
      {splitting && intervalDays !== null && (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t('form.installments.everyDays', { days: intervalDays })}
        </p>
      )}
      {notAPurchase && (
        <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
          {t('form.installments.needsPurchase')}
        </p>
      )}

      {splitting && !notAPurchase && (
        <section aria-label={t('form.installments.planLabel')} className="space-y-3">
          {plan.status === 'loading' && (
            <p className="text-sm text-gray-500 dark:text-gray-400" role="status">
              {t('form.installments.loading')}
            </p>
          )}
          {plan.status === 'error' && (
            <div className="text-sm text-red-600 dark:text-red-400" role="alert">
              {t('form.installments.previewFailed')}{' '}
              <button type="button" onClick={plan.retry} className="underline hover:no-underline">
                {t('form.installments.retry')}
              </button>
            </div>
          )}
          {plan.status === 'ready' && plan.rows && plan.rows.length > 0 && (
            <>
              <p className="text-sm text-gray-700 dark:text-gray-300">
                {t('form.installments.summary', {
                  count: plan.rows.length,
                  amount: formatCurrency(Math.abs(plan.rows[0].amount), currencyCode),
                  firstDate: formatDate(plan.rows[0].date),
                  total: amount === undefined ? '' : formatCurrency(Math.abs(amount), currencyCode),
                })}
              </p>
              <ol className="space-y-2">
                {plan.rows.map((row, index) => (
                  <li key={row.number} className="grid grid-cols-[auto_1fr_1fr] gap-2 items-end">
                    <span className="pb-2 text-sm text-gray-500 dark:text-gray-400 tabular-nums">
                      {t('form.installments.rowNumber', { number: row.number, count: plan.rows!.length })}
                    </span>
                    <DateInput
                      label={t('form.installments.rowDate', { number: row.number })}
                      value={row.date}
                      onDateChange={(date) => plan.setRowDate(index, date)}
                    />
                    <CurrencyInput
                      label={t('form.installments.rowAmount', { number: row.number })}
                      prefix={symbol}
                      decimalPlaces={decimals}
                      value={Number.isFinite(row.amount) ? row.amount : undefined}
                      onChange={(value) => plan.setRowAmount(index, value)}
                      allowSignToggle
                    />
                  </li>
                ))}
              </ol>
              <p
                className={`text-sm ${plan.difference === 0 ? 'text-gray-700 dark:text-gray-300' : 'text-red-600 dark:text-red-400'}`}
                aria-live="polite"
              >
                {plan.sum === null || plan.difference === null
                  ? t('form.installments.sumIncomplete')
                  : plan.difference === 0
                    ? t('form.installments.sumMatches', { sum: formatCurrency(plan.sum, currencyCode) })
                    : t('form.installments.sumDiffers', {
                        sum: formatCurrency(plan.sum, currencyCode),
                        difference: formatCurrency(plan.difference, currencyCode),
                      })}
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
