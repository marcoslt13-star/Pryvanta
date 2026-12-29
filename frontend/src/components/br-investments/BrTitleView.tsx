'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { BrAsset } from '@/types/br-asset';
import { BrPortfolioEvent, BrPortfolioTitle } from '@/types/br-position';
import { BrEventsTable } from './BrEventsTable';
import { useBrFigures } from './BrFigure';

interface Props {
  title: BrPortfolioTitle;
  asset: BrAsset;
  events: BrPortfolioEvent[];
  onBack: () => void;
  onUndo: (loadId: string, name: string) => void;
  onReverse: (id: string, reason: string) => Promise<void>;
}

/** One title: its net profit, the path to it, its purchases and movements. */
export function BrTitleView({ title, asset, events, onBack, onUndo, onReverse }: Props) {
  const t = useTranslations('brInvestments');
  const { formatDate } = useDateFormat();
  const { formatQuantity } = useNumberFormat();
  const { money, profit, rate } = useBrFigures(asset.currencyCode);
  const { summary, lots } = title;
  const loads = [...new Set(lots.flatMap((lot) => (lot.loadId ? [lot.loadId] : [])))];
  const byUnit = asset.product === 'TESOURO_DIRETO' || asset.product === 'FUND';

  const path = [
    ['gross', profit(summary.grossProfit)],
    ['paidTax', money(summary.taxes)],
    ['paidFees', money(summary.fees)],
    ['onRedemption', money(summary.onRedemption)],
    ['net', profit(summary.netProfit)],
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{asset.name}</h2>
        <Button variant="outline" size="sm" onClick={onBack}>
          {t('form.back')}
        </Button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={`${CARD_CLASS} p-4 space-y-3`}>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('portfolio.net')}</p>
          <p className="text-3xl font-semibold">{profit(summary.netProfit)}</p>
          {summary.missing && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              {t(`portfolio.howTo.${summary.missing}`)}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 text-sm text-gray-900 dark:text-gray-100">
            {(
              [
                ['percent', rate(summary.totalPercent)],
                ['yearly', rate(summary.yearlyPercent)],
                ['principal', money(summary.principal)],
                ['netBalance', money(summary.netBalance)],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt className="text-gray-500 dark:text-gray-400">{t(`portfolio.${key}`)}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={`${CARD_CLASS} p-4`}>
          <dl className="space-y-2 text-sm text-gray-900 dark:text-gray-100">
            {path.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-3">
                <dt className="text-gray-500 dark:text-gray-400">{t(`portfolio.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <section className={`${CARD_CLASS} overflow-x-auto`}>
        <table className={TABLE_CLASS}>
          <thead>
            <tr>
              <Th>{t('positions.date')}</Th>
              {byUnit && <Th align="right">{t('opening.quantity')}</Th>}
              <Th align="right">{t('positions.cost')}</Th>
              <Th align="right">{t('positions.gross')}</Th>
              <Th align="right">{t('positions.net')}</Th>
              <Th>{t('positions.balanceDate')}</Th>
            </tr>
          </thead>
          <tbody className={TABLE_BODY_CLASS}>
            {lots.map((lot) => (
              <tr key={lot.id}>
                <Td>
                  {lot.applicationDate
                    ? formatDate(lot.applicationDate)
                    : t('positions.aggregate')}
                  {lot.closed && ` (${t('portfolio.closed')})`}
                </Td>
                {byUnit && (
                  <Td align="right">
                    {lot.quantity === null ? t('positions.unknown') : formatQuantity(lot.quantity)}
                  </Td>
                )}
                <Td align="right">{money(lot.cost)}</Td>
                <Td align="right">{money(lot.grossBalance)}</Td>
                <Td align="right">{money(lot.netBalance)}</Td>
                <Td>
                  {lot.stale
                    ? t('portfolio.stale')
                    : lot.balanceDate && formatDate(lot.balanceDate)}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
        {loads.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2 p-4">
            {loads.map((loadId) => (
              <Button
                key={loadId}
                variant="outline"
                size="sm"
                onClick={() => onUndo(loadId, asset.name)}
              >
                {t('positions.undo')}
              </Button>
            ))}
          </div>
        )}
      </section>
      <BrEventsTable events={events} assets={[asset]} onReverse={onReverse} />
    </div>
  );
}
