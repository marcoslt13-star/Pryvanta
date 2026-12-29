'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { CARD_CLASS } from '@/components/ui/Card';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { FormActions } from '@/components/ui/FormActions';
import { NumericInput } from '@/components/ui/NumericInput';
import { Select } from '@/components/ui/Select';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { brPositionsApi } from '@/lib/br-positions';
import { newClientId } from '@/lib/client-id';
import { getErrorMessage } from '@/lib/errors';
import { entryDecimalPlaces } from '@/lib/format';
import { Account } from '@/types/account';
import { BrAsset, BrProduct } from '@/types/br-asset';
import {
  BrEventData,
  BrEventPreview,
  BrMovementType,
  BrPortfolio,
} from '@/types/br-position';
import { useBrFigures } from './BrFigure';

interface Props {
  assets: BrAsset[];
  accounts: Account[];
  portfolio: BrPortfolio;
  initialAssetId?: string;
  onConfirm: (data: BrEventData, idempotencyKey: string) => Promise<void>;
  onCancel: () => void;
}

/** Mirrors the server's list: what each product admits. */
const PRODUCT_TYPES: Record<BrProduct, readonly BrMovementType[]> = {
  TESOURO_DIRETO: ['INTEREST', 'REDEMPTION', 'MATURITY', 'FEE', 'BUY'],
  CDB: ['REDEMPTION', 'MATURITY', 'INTEREST', 'FEE', 'BUY'],
  LCI: ['REDEMPTION', 'MATURITY', 'INTEREST', 'FEE', 'BUY'],
  LCA: ['REDEMPTION', 'MATURITY', 'INTEREST', 'FEE', 'BUY'],
  CRA: ['INTEREST', 'AMORTISATION', 'REDEMPTION', 'MATURITY', 'FEE', 'BUY'],
  FUND: ['REDEMPTION', 'COME_COTAS', 'INTEREST', 'FEE', 'BUY'],
};

type Field =
  | 'gross'
  | 'principal'
  | 'quantity'
  | 'balanceLeft'
  | 'incomeTax'
  | 'iof'
  | 'fees';

/** Title, type and account, then the figures; the preview sits beside them. */
export function BrTransactionForm({
  assets,
  accounts,
  portfolio,
  initialAssetId,
  onConfirm,
  onCancel,
}: Props) {
  const t = useTranslations('brInvestments');
  const today = useFinancialToday();
  const { formatDate } = useDateFormat();
  const { formatCurrency, formatQuantity } = useNumberFormat();
  const [assetId, setAssetId] = useState(initialAssetId ?? '');
  const [chosenType, setType] = useState<BrMovementType | ''>('');
  const [chosenAccount, setAccountId] = useState('');
  const [tradeDate, setTradeDate] = useState(today);
  const [figures, setFigures] = useState<Partial<Record<Field, number>>>({});
  const [applicationId, setApplicationId] = useState('');
  const [redeemedAll, setRedeemedAll] = useState(false);
  const [isSaving, setSaving] = useState(false);
  // The answer is kept with the request it answers, so a stale one never shows.
  const [answer, setAnswer] = useState<{
    key: string;
    preview?: BrEventPreview;
    error?: string;
  } | null>(null);
  // One key per form: confirming twice writes once.
  const [idempotencyKey] = useState(newClientId);

  const asset = assets.find((entry) => entry.id === assetId);
  const types = asset ? PRODUCT_TYPES[asset.product] : [];
  const type = (
    chosenType && types.includes(chosenType) ? chosenType : (types[0] ?? '')
  ) as BrMovementType | '';
  const brokerage = accounts.filter(
    (account) =>
      account.accountType === 'INVESTMENT' &&
      account.accountSubType !== 'INVESTMENT_CASH' &&
      !account.isClosed &&
      (!asset || account.currencyCode === asset.currencyCode),
  );
  const held = portfolio.titles.find((title) => title.assetId === assetId);
  const accountId = chosenAccount || held?.accountId || '';
  const open = (
    portfolio.titles.find(
      (title) => title.assetId === assetId && title.accountId === accountId,
    )?.lots ?? []
  ).filter((lot) => !lot.closed);
  const currency = asset?.currencyCode ?? 'BRL';
  const places = entryDecimalPlaces(currency);
  const { money, profit } = useBrFigures(currency);

  const byUnit = asset?.product === 'TESOURO_DIRETO' || asset?.product === 'FUND';
  const picksPurchase =
    type === 'REDEMPTION' && asset !== undefined && asset.product !== 'TESOURO_DIRETO';
  const takesDiscounts = ['INTEREST', 'REDEMPTION', 'MATURITY', 'AMORTISATION'].includes(type);
  const ready = asset !== undefined && type !== '' && accountId !== '' && tradeDate !== '';

  const data: BrEventData | null = ready
    ? {
        assetId,
        accountId,
        eventType: type,
        tradeDate,
        ...figures,
        applicationId: picksPurchase ? applicationId || null : null,
        redeemedAll: type === 'REDEMPTION' && !byUnit ? redeemedAll : false,
      }
    : null;
  const request = data ? JSON.stringify(data) : '';
  const hasFigure = Object.values(figures).some((value) => value !== undefined);

  useEffect(() => {
    if (!request || !hasFigure) return;
    const timer = setTimeout(() => {
      brPositionsApi
        .previewEvent(JSON.parse(request) as BrEventData)
        .then((preview) => setAnswer({ key: request, preview }))
        .catch((error) =>
          setAnswer({ key: request, error: getErrorMessage(error, t('opening.reviewFailed')) }),
        );
    }, 400);
    return () => clearTimeout(timer);
  }, [request, hasFigure, t]);

  const current = answer?.key === request ? answer : null;
  const preview = current?.preview;

  const choose = (patch: () => void) => {
    patch();
    setFigures({});
    setApplicationId('');
    setRedeemedAll(false);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data || !preview) return;
    setSaving(true);
    try {
      await onConfirm(data, idempotencyKey);
    } catch (error) {
      toast.error(getErrorMessage(error, t('movement.saveFailed')));
    }
    setSaving(false);
  };

  const set = (name: Field) => (value: number | undefined) =>
    setFigures((previous) => ({ ...previous, [name]: value }));
  const amount = (name: Field, label: string) => (
    <CurrencyInput
      id={`br-move-${name}`}
      label={label}
      decimalPlaces={places}
      allowNegative={false}
      value={figures[name]}
      onChange={set(name)}
    />
  );
  const units = (value: number | null) =>
    value === null ? t('positions.unknown') : formatQuantity(value);

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start"
    >
      <section className={`${CARD_CLASS} p-4 space-y-4`}>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {t('movement.new')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id="br-move-asset"
            label={t('opening.asset')}
            value={assetId}
            onChange={(e) =>
              choose(() => {
                setAssetId(e.target.value);
                setAccountId('');
              })
            }
            options={[
              { value: '', label: t('opening.choose') },
              ...assets.map((entry) => ({ value: entry.id, label: entry.name })),
            ]}
          />
          <Select
            id="br-move-type"
            label={t('movement.type')}
            value={type}
            onChange={(e) => choose(() => setType(e.target.value as BrMovementType))}
            options={types.map((value) => ({ value, label: t(`movement.types.${value}`) }))}
          />
          <Select
            id="br-move-account"
            label={t('opening.account')}
            value={accountId}
            onChange={(e) => choose(() => setAccountId(e.target.value))}
            options={[
              { value: '', label: t('opening.choose') },
              ...brokerage.map((account) => ({ value: account.id, label: account.name })),
            ]}
          />
          <DateInput
            id="br-move-date"
            label={t('movement.date')}
            value={tradeDate}
            onDateChange={setTradeDate}
          />
        </div>
        {type !== '' && (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t(`movement.help.${type}`)}</p>
        )}
        {asset && type !== '' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {picksPurchase && (
              <Select
                id="br-move-purchase"
                label={t('movement.purchase')}
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                options={[
                  { value: '', label: t(byUnit ? 'movement.oldestFirst' : 'opening.choose') },
                  ...open.map((lot) => ({
                    value: lot.id,
                    label: `${
                      lot.applicationDate
                        ? formatDate(lot.applicationDate)
                        : t('positions.aggregate')
                    } - ${
                      lot.principal === null
                        ? t('positions.unknown')
                        : formatCurrency(lot.principal, currency)
                    }`,
                  })),
                ]}
              />
            )}
            {type === 'BUY' && amount('gross', t('opening.amount'))}
            {(type === 'INTEREST' || type === 'REDEMPTION' || type === 'MATURITY') &&
              amount('gross', t('movement.gross'))}
            {type === 'AMORTISATION' && (
              <>
                {amount('principal', t('movement.returned'))}
                {amount('gross', t('movement.interestSame'))}
              </>
            )}
            {byUnit && ['BUY', 'REDEMPTION', 'COME_COTAS'].includes(type) && (
              <NumericInput
                id="br-move-quantity"
                label={t('opening.quantity')}
                decimalPlaces={8}
                value={figures.quantity}
                onChange={set('quantity')}
              />
            )}
            {type === 'COME_COTAS' && amount('incomeTax', t('movement.tax'))}
            {type === 'FEE' && amount('fees', t('movement.fees'))}
            {type === 'BUY' && amount('fees', t('opening.costs'))}
            {type === 'REDEMPTION' && !byUnit && (
              <>
                <div className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100">
                  <ToggleSwitch
                    label={t('movement.all_redeemed')}
                    checked={redeemedAll}
                    onChange={setRedeemedAll}
                  />
                  <span aria-hidden="true">{t('movement.all_redeemed')}</span>
                </div>
                {!redeemedAll && amount('balanceLeft', t('movement.left'))}
              </>
            )}
            {takesDiscounts && (
              <>
                {amount('incomeTax', t('discount.incomeTax'))}
                {amount('iof', t('discount.iof'))}
                {amount('fees', t('movement.fees'))}
              </>
            )}
          </div>
        )}
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('movement.noMoney')}</p>
        <FormActions
          onCancel={onCancel}
          submitLabel={t('movement.create')}
          isSubmitting={isSaving}
          submitDisabled={!preview}
        />
      </section>
      <aside aria-live="polite" className={`${CARD_CLASS} p-4 space-y-3 lg:sticky lg:top-4`}>
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
          {t('movement.beforeAfter')}
        </h3>
        {current?.error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {current.error}
          </p>
        )}
        {!preview ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('movement.fill')}</p>
        ) : (
          <div className="space-y-3 text-sm text-gray-900 dark:text-gray-100">
            <p>
              {t(type === 'BUY' || type === 'FEE' ? 'movement.goesOut' : 'movement.comesIn')}
              <span className="block text-2xl font-semibold">{money(preview.cash)}</span>
            </p>
            {preview.profit !== null && (
              <p className="flex justify-between gap-3">
                <span>{t('movement.profit')}</span>
                {profit(preview.profit)}
              </p>
            )}
            <table className="w-full">
              <thead>
                <tr className="text-gray-500 dark:text-gray-400">
                  <th />
                  <th className="text-right font-medium">{t('movement.before')}</th>
                  <th className="text-right font-medium">{t('movement.after')}</th>
                </tr>
              </thead>
              <tbody>
                {byUnit && (
                  <tr>
                    <td>{t('opening.quantity')}</td>
                    <td className="text-right">{units(preview.before.quantity)}</td>
                    <td className="text-right">{units(preview.after.quantity)}</td>
                  </tr>
                )}
                <tr>
                  <td>{t('portfolio.principal')}</td>
                  <td className="text-right">{money(preview.before.principal)}</td>
                  <td className="text-right">{money(preview.after.principal)}</td>
                </tr>
                <tr>
                  <td>{t('movement.received')}</td>
                  <td className="text-right">{money(preview.before.received)}</td>
                  <td className="text-right">{money(preview.after.received)}</td>
                </tr>
              </tbody>
            </table>
            {preview.closes > 0 && (
              <p className="text-amber-700 dark:text-amber-400">
                {t('movement.closes', { count: preview.closes })}
              </p>
            )}
            {preview.duplicate && (
              <p className="text-amber-700 dark:text-amber-400">{t('movement.duplicate')}</p>
            )}
            {type !== 'BUY' && type !== 'FEE' && (
              <p className="text-gray-500 dark:text-gray-400">{t('movement.thenBalance')}</p>
            )}
          </div>
        )}
      </aside>
    </form>
  );
}
