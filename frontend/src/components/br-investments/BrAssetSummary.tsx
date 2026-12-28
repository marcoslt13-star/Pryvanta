'use client';

import { useTranslations } from 'next-intl';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { BrFormValues, brFormKind } from '@/lib/br-asset-fields';
import {
  brDiscounts,
  brRatePlaces,
  findLikelyDuplicates,
  nextInterestDates,
  titleKindOf,
} from '@/lib/br-asset-form';
import { BrAsset } from '@/types/br-asset';

const WARNING =
  'mt-4 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 p-3 text-amber-900 dark:text-amber-200';

interface BrAssetSummaryProps {
  values: BrFormValues;
  name: string;
  assets: readonly BrAsset[];
  editingId?: string;
}

/** The title as it will be saved, and what will be taken from its gain. */
export function BrAssetSummary({ values, name, assets, editingId }: BrAssetSummaryProps) {
  const t = useTranslations('brInvestments');
  const { formatDate } = useDateFormat();
  const { formatNumber } = useNumberFormat();
  const kind = brFormKind(values.product);
  const duplicates = findLikelyDuplicates(assets, values, editingId);
  const interest = nextInterestDates(values);
  const rateForm =
    kind === 'treasury'
      ? values.yieldBase === 'SELIC'
        ? 'SELIC_PLUS'
        : values.yieldBase === 'PREFIXADO'
          ? 'PREFIXED'
          : 'IPCA_PLUS'
      : values.rateForm;
  const rate =
    typeof values.contractedRate === 'number'
      ? t(`rateShow.${rateForm}`, {
          rate: formatNumber(values.contractedRate, brRatePlaces(values.contractedRate)),
        })
      : '';
  const issuer =
    kind === 'treasury'
      ? t('summary.treasury')
      : String(values.issuerName || values.manager || values.administrator || '');

  const line = (label: string, value: string) => (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="min-w-0 break-words text-right text-gray-900 dark:text-gray-100">
        {value || <span className="text-gray-400 dark:text-gray-500">{t('summary.notFilled')}</span>}
      </dd>
    </div>
  );

  return (
    <aside className="w-full self-start text-sm lg:sticky lg:top-0">
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <p className="font-medium text-gray-900 dark:text-gray-100">{t('summary.title')}</p>
        <p className="mt-3 break-words text-base font-semibold text-gray-900 dark:text-gray-100">
          {name || t('summary.noName')}
        </p>
        <dl className="mt-3 space-y-2">
          {line(
            t('field.product'),
            kind === 'treasury'
              ? t(`titleKind.${titleKindOf(values)}`)
              : t(`product.${values.product}`),
          )}
          {kind === 'fund' ? (
            line(t('field.fundCategory'), t(`option.fundCategory.${values.fundCategory}`))
          ) : (
            <>
              {line(t('field.bankIssuer'), issuer)}
              {line(t('list.rate'), rate)}
              {line(
                t('field.maturityDate'),
                values.maturityDate ? formatDate(String(values.maturityDate)) : '',
              )}
            </>
          )}
          {interest.length > 0 &&
            line(t('summary.interestOn'), interest.map((date) => formatDate(date)).join(', '))}
        </dl>

        <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-4">
          <p className="font-medium text-gray-900 dark:text-gray-100">{t('summary.discounts')}</p>
          <dl className="mt-2 space-y-3">
            {brDiscounts(values).map((discount) => (
              <div key={discount.key}>
                <dt className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t(`discount.${discount.key}`)}
                </dt>
                <dd className="text-xs text-gray-500 dark:text-gray-400">
                  {t(`discountText.${discount.text}`)}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {values.taxRegime === 'EQUITY' && values.comeCotas === 'SUBJECT' && (
          <div role="status" className={WARNING}>
            {t('summary.equityComeCotas')}
          </div>
        )}
        {duplicates.length > 0 && (
          <div role="status" className={WARNING}>
            <p className="font-medium">{t('duplicate.title')}</p>
            <ul className="mt-1 list-disc pl-5">
              {duplicates.map((asset) => (
                <li key={asset.id}>{asset.name}</li>
              ))}
            </ul>
            <p className="mt-1 text-xs">{t('duplicate.hint')}</p>
          </div>
        )}
      </div>
    </aside>
  );
}
