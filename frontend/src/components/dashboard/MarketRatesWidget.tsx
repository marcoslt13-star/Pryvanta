'use client';

import { useTranslations } from 'next-intl';
import { brPositionsApi } from '@/lib/br-positions';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useReportData } from '@/hooks/useReportData';
import type { BrMarketRates } from '@/types/br-position';
import { WidgetCard, WidgetMessage } from './WidgetCard';

const WIDGET_ID = 'market-rates';
const FIGURES = ['eur', 'usd', 'cdi', 'selic', 'ipca'] as const;

/** Euro and dollar in reais, CDI, Selic and IPCA, each with its own date. */
export function MarketRatesWidget({ widgetId = WIDGET_ID }: { widgetId?: string }) {
  const t = useTranslations('dashboard');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const { formatDate, formatMonth } = useDateFormat();
  const rates = useReportData(() => brPositionsApi.getMarketRates(), []);

  const valueOf = (key: (typeof FIGURES)[number], figure: BrMarketRates['cdi']) => {
    if (!figure) return '—';
    return key === 'eur' || key === 'usd' ? formatCurrency(figure.value, 'BRL') : formatPercent(figure.value, 2);
  };

  return (
    <WidgetCard title={t('marketRates.title')} widgetId={widgetId}>
      {rates.isLoading ? (
        <div className="h-16 animate-pulse skeleton-shimmer rounded-md bg-gray-100 dark:bg-gray-700/50" />
      ) : rates.error || !rates.data ? (
        <WidgetMessage>{t('marketRates.loadFailed')}</WidgetMessage>
      ) : (
        <dl className="grid grid-cols-2 gap-y-3 text-center sm:grid-cols-3 lg:grid-cols-5">
          {FIGURES.map((key) => {
            const figure = rates.data?.[key] ?? null;
            return (
              <div key={key} className="border-gray-200 px-2 dark:border-gray-700 lg:border-l lg:first:border-l-0">
                <dt className="text-xs text-gray-500 dark:text-gray-400">{t(`marketRates.${key}`)}</dt>
                <dd className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                  {valueOf(key, figure)}
                </dd>
                <dd className="text-xs text-gray-500 dark:text-gray-400">
                  {figure
                    ? key === 'ipca'
                      ? formatMonth(figure.date.slice(0, 7))
                      : formatDate(figure.date)
                    : t('marketRates.unavailable')}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </WidgetCard>
  );
}
