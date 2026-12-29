'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { FormActions } from '@/components/ui/FormActions';
import { NumericInput } from '@/components/ui/NumericInput';
import { Select } from '@/components/ui/Select';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { brPositionsApi } from '@/lib/br-positions';
import { newClientId } from '@/lib/client-id';
import { getErrorMessage } from '@/lib/errors';
import { entryDecimalPlaces } from '@/lib/format';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import { BrOpeningLoadData, BrOpeningPreview, BrOpeningRowData } from '@/types/br-position';

interface Props {
  assets: BrAsset[];
  accounts: Account[];
  initialAssetId?: string;
  onConfirm: (data: BrOpeningLoadData, idempotencyKey: string) => Promise<void>;
  onCancel: () => void;
}

const EXEMPT_PRODUCTS = ['LCI', 'LCA', 'CRA'];

interface Row extends BrOpeningRowData {
  key: string;
}

const emptyRow = (): Row => ({ key: newClientId() });

/** Titles already held: fill in, review what the server read, confirm. */
export function BrOpeningForm({
  assets,
  accounts,
  initialAssetId,
  onConfirm,
  onCancel,
}: Props) {
  const t = useTranslations('brInvestments');
  const { formatCurrency } = useNumberFormat();
  const today = useFinancialToday();
  const [step, setStep] = useState<1 | 2 | 3>(initialAssetId ? 2 : 1);
  const [assetId, setAssetId] = useState(initialAssetId ?? '');
  const [accountId, setAccountId] = useState('');
  const [isAggregate, setAggregate] = useState(false);
  const [referenceDate, setReferenceDate] = useState(today);
  const [interest, setInterest] = useState<number | undefined>(undefined);
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);
  const [review, setReview] = useState<{
    data: BrOpeningLoadData;
    preview: BrOpeningPreview;
    idempotencyKey: string;
  } | null>(null);
  const [isBusy, setBusy] = useState(false);

  const asset = assets.find((entry) => entry.id === assetId);
  const places = entryDecimalPlaces(asset?.currencyCode ?? 'BRL');
  const brokerage = accounts.filter(
    (account) =>
      account.accountType === 'INVESTMENT' &&
      account.accountSubType !== 'INVESTMENT_CASH' &&
      !account.isClosed &&
      (!asset || account.currencyCode === asset.currencyCode),
  );

  const toData = (): BrOpeningLoadData => ({
    assetId,
    accountId,
    referenceDate,
    isAggregate,
    interestReceived: interest ?? null,
    rows: (isAggregate ? rows.slice(0, 1) : rows).map((row) => ({
      applicationDate: isAggregate ? null : row.applicationDate || null,
      integralisationDate:
        asset && EXEMPT_PRODUCTS.includes(asset.product) ? row.integralisationDate || null : null,
      amount: row.amount ?? null,
      quantity: row.quantity ?? null,
      purchaseCosts: row.purchaseCosts ?? null,
      grossBalance: row.grossBalance ?? null,
      netBalance: row.netBalance ?? null,
    })),
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (review) {
        await onConfirm(review.data, review.idempotencyKey);
      } else {
        const data = toData();
        const preview = await brPositionsApi.preview(data);
        // One key per review: confirming it twice writes once.
        setReview({ data, preview, idempotencyKey: newClientId() });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, t('opening.reviewFailed')));
    }
    setBusy(false);
  };

  const steps = (current: number) => (
    <ol className="flex flex-wrap gap-3 text-sm">
      {['asset', 'mode', 'data', 'check'].map((key, index) => (
        <li
          key={key}
          aria-current={current === index + 1 ? 'step' : undefined}
          className={
            current === index + 1
              ? 'font-semibold text-blue-600 dark:text-blue-400'
              : 'text-gray-500 dark:text-gray-400'
          }
        >
          {index + 1}. {t(`opening.steps.${key}`)}
        </li>
      ))}
    </ol>
  );

  if (step === 1 && !review) {
    return (
      <div className="space-y-4">
        {steps(1)}
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
          {t('opening.which')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {assets.map((entry) => (
            <Button
              key={entry.id}
              type="button"
              variant="outline"
              onClick={() => {
                setAssetId(entry.id);
                setAccountId('');
                setStep(2);
              }}
            >
              {entry.name}
            </Button>
          ))}
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('opening.registerFirst')}</p>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('form.back')}
        </Button>
      </div>
    );
  }

  if (step === 2 && !review) {
    return (
      <div className="space-y-4">
        {steps(2)}
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{asset?.name}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[false, true].map((aggregate) => (
            <Button
              key={String(aggregate)}
              type="button"
              variant="outline"
              onClick={() => {
                setAggregate(aggregate);
                setStep(3);
              }}
            >
              {t(aggregate ? 'opening.aggregate' : 'opening.purchases')}
            </Button>
          ))}
        </div>
        <Button type="button" variant="outline" onClick={() => setStep(1)}>
          {t('form.back')}
        </Button>
      </div>
    );
  }

  if (review) {
    const { totals, likelyDuplicates } = review.preview;
    const money = (value: number | null) =>
      value === null
        ? t('positions.unknown')
        : formatCurrency(value, asset?.currencyCode ?? 'BRL');
    return (
      <form onSubmit={submit} className="space-y-4">
        {steps(4)}
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{asset?.name}</h3>
        <dl className="grid grid-cols-2 gap-2 text-sm text-gray-900 dark:text-gray-100">
          <dt>{t('opening.count')}</dt>
          <dd className="text-right">{totals.count}</dd>
          <dt>{t('positions.cost')}</dt>
          <dd className="text-right">{money(totals.amount)}</dd>
          <dt>{t('positions.gross')}</dt>
          <dd className="text-right">{money(totals.grossBalance)}</dd>
          <dt>{t('positions.net')}</dt>
          <dd className="text-right">{money(totals.netBalance)}</dd>
        </dl>
        {likelyDuplicates.length > 0 && (
          <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">
            {t('opening.duplicates', { count: likelyDuplicates.length })}
          </p>
        )}
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('opening.noMoney')}</p>
        <div className="flex flex-wrap items-end justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => setReview(null)} className="mr-auto">
            {t('form.back')}
          </Button>
          <FormActions
            className="pt-0"
            onCancel={onCancel}
            submitLabel={t('opening.confirm')}
            isSubmitting={isBusy}
          />
        </div>
      </form>
    );
  }

  const change = (key: string, patch: BrOpeningRowData) =>
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {steps(3)}
      <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{asset?.name}</h3>
      <Button type="button" variant="outline" size="sm" onClick={() => setStep(2)}>
        {t('form.back')}
      </Button>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          id="br-open-account"
          label={t('opening.account')}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          options={[
            { value: '', label: t('opening.choose') },
            ...brokerage.map((account) => ({ value: account.id, label: account.name })),
          ]}
        />
        <DateInput
          id="br-open-reference"
          label={t('balances.date')}
          value={referenceDate}
          onDateChange={setReferenceDate}
        />
      </div>
      {brokerage.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">{t('opening.noAccount')}</p>
      )}

      {(isAggregate ? rows.slice(0, 1) : rows).map((row, index) => {
        const id = (name: string) => `br-open-${name}-${row.key}`;
        const money = (
          name: 'amount' | 'purchaseCosts' | 'grossBalance' | 'netBalance',
          label: string,
        ) => (
          <CurrencyInput
            id={id(name)}
            label={label}
            decimalPlaces={places}
            allowNegative={false}
            value={row[name] ?? undefined}
            onChange={(value) => change(row.key, { [name]: value })}
          />
        );
        return (
          <fieldset
            key={row.key}
            className="border-t border-gray-200 dark:border-gray-700 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {isAggregate ? t('positions.aggregate') : t('opening.purchase', { number: index + 1 })}
            </legend>
            {!isAggregate && (
              <DateInput
                id={id('date')}
                label={t('positions.date')}
                value={row.applicationDate ?? ''}
                onDateChange={(applicationDate) => change(row.key, { applicationDate })}
              />
            )}
            {!isAggregate && asset && EXEMPT_PRODUCTS.includes(asset.product) && (
              <DateInput
                id={id('integralisation')}
                label={t('opening.integralisation')}
                value={row.integralisationDate ?? ''}
                onDateChange={(integralisationDate) => change(row.key, { integralisationDate })}
              />
            )}
            {money('amount', t('opening.amount'))}
            {asset && (asset.product === 'TESOURO_DIRETO' || asset.product === 'FUND') && (
              <NumericInput
                id={id('quantity')}
                label={t('opening.quantity')}
                decimalPlaces={8}
                value={row.quantity ?? undefined}
                onChange={(quantity) => change(row.key, { quantity })}
              />
            )}
            {money('purchaseCosts', t('opening.costs'))}
            {money('grossBalance', t('positions.gross'))}
            {money('netBalance', t('positions.net'))}
            {!isAggregate && rows.length > 1 && (
              <div className="sm:col-span-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRows((previous) => previous.filter((r) => r.key !== row.key))}
                >
                  {t('opening.removePurchase')}
                </Button>
              </div>
            )}
          </fieldset>
        );
      })}
      {!isAggregate && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setRows((previous) => [...previous, emptyRow()])}
        >
          {t('opening.addPurchase')}
        </Button>
      )}
      <div className="sm:max-w-xs">
        <CurrencyInput
          id="br-open-interest"
          label={t('opening.interest')}
          decimalPlaces={places}
          allowNegative={false}
          value={interest}
          onChange={setInterest}
        />
      </div>
      <FormActions
        onCancel={onCancel}
        submitLabel={t('opening.review')}
        isSubmitting={isBusy}
        submitDisabled={!assetId || !accountId || !referenceDate}
      />
    </form>
  );
}
