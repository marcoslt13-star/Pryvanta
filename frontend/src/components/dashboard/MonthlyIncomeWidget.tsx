'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { builtInReportsApi } from '@/lib/built-in-reports';
import { brPositionsApi } from '@/lib/br-positions';
import { useExchangeRates } from '@/hooks/useExchangeRates';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useReportData } from '@/hooks/useReportData';
import { useWidgetConfig } from '@/hooks/useWidgetConfig';
import { usePreferencesStore } from '@/store/preferencesStore';
import { pendingIncomeOccurrences } from '@/lib/forecast';
import { parseLocalDate } from '@/lib/utils';
import { sumMoney } from '@/lib/format';
import { CHART_COLOURS, CHART_COLOURS_INCOME } from '@/lib/chart-colours';
import { PartialTotal } from '@/components/ui/PartialTotal';
import { NumericInput } from '@/components/ui/NumericInput';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { categoriesApi } from '@/lib/categories';
import { isIncomeCategory } from '@/lib/category-type';
import { ChartTooltipPanel } from '@/components/reports/ChartTooltip';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import type { BrMonthlyIncome } from '@/types/br-position';
import { DonutCalloutChart, DonutCalloutViewHint, type DonutCalloutSlice } from './DonutCalloutChart';
import { WidgetCard, WidgetConfigRow, WidgetMessage } from './WidgetCard';
import { WidgetSegmentedControl } from './WidgetSegmentedControl';
import { MONTHLY_INCOME_DEFAULT, type MonthlyIncomeConfig } from './widget-config';

const WIDGET_ID = 'monthly-income';
const INDEXES = ['cdi', 'ipca', 'selic'] as const;
const NO_TITLES: BrMonthlyIncome[] = [];

interface MonthlyIncomeWidgetProps {
  widgetId?: string;
  scheduledTransactions: ScheduledTransaction[];
  isLoading: boolean;
  /** The scheduled transactions request failed: the month would look complete without them. */
  scheduledError?: boolean;
}

interface IncomeSlice extends DonutCalloutSlice {
  percent: number | null;
  title?: BrMonthlyIncome;
}

/** The first and last day of the month `today` (yyyy-MM-dd) is in. */
function monthBounds(today: string) {
  const month = today.slice(0, 7);
  const [year, number] = month.split('-').map(Number);
  const last = String(new Date(year, number, 0).getDate()).padStart(2, '0');
  return { month, start: `${month}-01`, end: `${month}-${last}` };
}

/**
 * This month's income: each Brazilian title's net yield (server-computed,
 * specification 13) beside the income posted and still scheduled.
 */
export function MonthlyIncomeWidget({
  widgetId = WIDGET_ID,
  scheduledTransactions,
  isLoading,
  scheduledError = false,
}: MonthlyIncomeWidgetProps) {
  const t = useTranslations('dashboard');
  const { formatCurrencyCompact: formatCurrency, formatCurrencyTight, formatPercent, defaultCurrency } =
    useNumberFormat();
  const { convert } = useExchangeRates();
  const { config, updateConfig } = useWidgetConfig<MonthlyIncomeConfig>(widgetId, MONTHLY_INCOME_DEFAULT);
  const brazil = usePreferencesStore((s) => s.preferences?.brazilMarketEnabled === true);
  const { month, start, end } = monthBounds(useFinancialToday());
  const { cdi, ipca, selic } = config;

  const report = useReportData(
    () => builtInReportsApi.getIncomeBySource({ startDate: start, endDate: end }),
    [start, end],
  );
  const investments = useReportData(
    async () => (brazil ? brPositionsApi.getMonthlyIncome(month, { cdi, ipca, selic }) : NO_TITLES),
    [brazil, month, cdi, ipca, selic],
  );

  const categories = useReportData(() => categoriesApi.getAll(), []);

  const currency = report.data?.currency ?? defaultCurrency;
  const titles = investments.data ?? NO_TITLES;

  const excluded = config.excludedSources;

  const { slices, total, gaps, negative, options } = useMemo(() => {
    const missingCurrencies = new Set<string>();
    const reasons: string[] = [];
    const into = (amount: number, from: string): number | null => {
      const value = from === currency ? amount : convert(amount, from, currency);
      if (value === null) missingCurrencies.add(from);
      return value;
    };

    const income = new Map<string, { name: string; value: number }>();
    const add = (key: string, name: string, value: number) =>
      income.set(key, { name, value: sumMoney([income.get(key)?.value ?? 0, value]) });
    for (const item of report.data?.data ?? []) {
      add(item.categoryId ?? item.categoryName, item.categoryName, item.total);
    }
    if (report.data && report.data.totalIncome === null) reasons.push(t('monthlyIncome.missing.income'));

    const byId = new Map((categories.data ?? []).map((category) => [category.id, category]));
    // Named as the income report names a source: "Parent: Child".
    const sourceName = (id: string) => {
      const category = byId.get(id)!;
      const parent = category.parentId ? byId.get(category.parentId) : undefined;
      return parent ? `${parent.name}: ${category.name}` : category.name;
    };

    let unread = scheduledError;
    for (const pending of pendingIncomeOccurrences(
      scheduledTransactions,
      parseLocalDate(start),
      parseLocalDate(end),
    )) {
      const { transaction, amount, lines } = pending;
      // A split whose lines no longer add up to the occurrence cannot be broken down.
      if (amount === null || (lines && sumMoney(lines.map((line) => Number(line.amount))) !== amount)) {
        unread = true;
        continue;
      }
      if (lines) {
        // As the income report does for a posted split: its income lines only.
        for (const line of lines) {
          const category = line.categoryId ? byId.get(line.categoryId) : undefined;
          if (line.transferAccountId || !category || !isIncomeCategory(category)) continue;
          const value = into(Number(line.amount), transaction.currencyCode);
          if (value !== null && value !== 0) add(category.id, sourceName(category.id), value);
        }
        continue;
      }
      const value = into(amount, transaction.currencyCode);
      if (value === null) continue;
      const id = transaction.category?.id;
      add(
        id ?? transaction.id,
        id && byId.has(id)
          ? sourceName(id)
          : (transaction.category?.name ?? transaction.name ?? t('monthlyIncome.other')),
        value,
      );
    }
    if (unread) reasons.push(t('monthlyIncome.missing.scheduled'));

    const yields: IncomeSlice[] = [];
    const losses: string[] = [];
    const amounts: number[] = [];
    for (const title of titles) {
      if (title.amount === null) {
        reasons.push(`${title.name}: ${t(`monthlyIncome.missing.${title.missing ?? 'balance'}`)}`);
        continue;
      }
      const value = into(title.amount, title.currencyCode);
      if (value === null) continue;
      amounts.push(value);
      if (value < 0) losses.push(title.name);
      if (value > 0) {
        yields.push({
          key: `${title.assetId}|${title.accountId}`,
          name: title.name,
          value,
          color: CHART_COLOURS[yields.length % CHART_COLOURS.length],
          percent: title.percent === null ? null : title.percent * 100,
          title,
        });
      }
    }

    const left = new Set(excluded);
    const shown = [...income].filter(([key]) => !left.has(key));
    const sources: IncomeSlice[] = shown.map(([key, item], index) => ({
      key,
      name: item.name,
      value: item.value,
      color: CHART_COLOURS_INCOME[index % CHART_COLOURS_INCOME.length],
      percent: null,
    }));
    for (const code of missingCurrencies) reasons.push(`${code}: ${t('monthlyIncome.missing.exchange')}`);

    return {
      slices: [...sources.filter((s) => s.value > 0), ...yields],
      total: {
        value: sumMoney([...sources.map((s) => s.value), ...amounts]),
        missingCurrencies: [...missingCurrencies],
        excludedCount: reasons.length,
      },
      gaps: reasons,
      negative: losses,
      options: [...income].map(([value, item]) => ({ value, label: item.name })),
    };
  }, [report.data, categories.data, excluded, titles, scheduledTransactions, scheduledError, start, end, currency, convert, t]);

  const view = config.view === 'legend' ? 'legend' : 'callouts';
  const bases = new Set(titles.filter((title) => title.amount !== null).map((title) => title.basis));
  const basis =
    bases.size === 2 ? 'mixed' : bases.has('REALIZED') ? 'realized' : bases.has('FORECAST') ? 'forecast' : null;
  const loading = isLoading || report.isLoading || investments.isLoading || categories.isLoading;
  const marked = (value: string) => (
    <PartialTotal total={total} displayCurrency={currency} explanation={gaps.join('; ')}>
      {value}
    </PartialTotal>
  );
  const valueOf = (value: number, slice: IncomeSlice) =>
    slice.percent === null
      ? formatCurrency(value, currency)
      : t('monthlyIncome.perMonth', {
          amount: formatCurrency(value, currency),
          percent: formatPercent(slice.percent, 2),
        });

  const configControls = (
    <>
      {brazil &&
        INDEXES.map((index) => (
          <WidgetConfigRow key={index} label={t(`monthlyIncome.${index}`)}>
            <NumericInput
              aria-label={t(`monthlyIncome.${index}`)}
              value={config[index]}
              onChange={(value) => updateConfig({ [index]: value })}
              max={1000}
            />
          </WidgetConfigRow>
        ))}
      {brazil && <p className="text-xs text-gray-500 dark:text-gray-400">{t('monthlyIncome.indexHint')}</p>}
      <WidgetConfigRow label={t('monthlyIncome.sources')}>
        <MultiSelect
          exclude
          ariaLabel={t('monthlyIncome.sources')}
          options={options}
          value={excluded ?? []}
          // "All except" mode: `value` is what is unticked, so a new source shows.
          onSelectionChange={(values, exclude) => {
            const ticked = new Set(values);
            updateConfig({
              excludedSources: exclude
                ? values
                : options.map((option) => option.value).filter((id) => !ticked.has(id)),
            });
          }}
          allLabel={t('monthlyIncome.allSources')}
          allExceptLabel={(count) => t('monthlyIncome.exceptSources', { count })}
          allExcludedLabel={t('monthlyIncome.noSources')}
        />
      </WidgetConfigRow>
      <WidgetConfigRow label={t('widgets.view')}>
        <WidgetSegmentedControl
          value={view}
          onChange={(next) => updateConfig({ view: next })}
          options={[
            { value: 'callouts', label: t('expensesPieChart.viewCallouts') },
            { value: 'legend', label: t('expensesPieChart.viewLegend') },
          ]}
        />
        <DonutCalloutViewHint />
      </WidgetConfigRow>
    </>
  );

  return (
    <WidgetCard
      title={t('monthlyIncome.title')}
      widgetId={widgetId}
      configTitle={t('monthlyIncome.title')}
      configControls={configControls}
      headerRight={
        basis && (
          <span className="text-sm text-gray-500 dark:text-gray-400">{t(`monthlyIncome.${basis}`)}</span>
        )
      }
    >
      {loading ? (
        <div className="flex-1 min-h-[260px] animate-pulse skeleton-shimmer rounded-md bg-gray-100 dark:bg-gray-700/50" />
      ) : report.error || investments.error || categories.error ? (
        <WidgetMessage>{t('monthlyIncome.loadFailed')}</WidgetMessage>
      ) : (
        <>
          {slices.length === 0 ? (
            <WidgetMessage>{t('monthlyIncome.empty')}</WidgetMessage>
          ) : (
            <DonutCalloutChart
              slices={slices}
              view={view}
              label={t('monthlyIncome.title')}
              formatValue={valueOf}
              legendAreaClassName="h-64"
              center={{
                label: t('monthlyIncome.total'),
                value: marked(formatCurrency(total.value, currency)),
                compactValue: marked(formatCurrencyTight(total.value, currency)),
              }}
              renderTooltip={(slice) => (
                <ChartTooltipPanel>
                  <p className="font-medium text-gray-900 dark:text-gray-100">{slice.name}</p>
                  <p className="text-gray-600 dark:text-gray-400">{valueOf(slice.value, slice)}</p>
                  {slice.title && (
                    <p className="text-gray-500 dark:text-gray-400">
                      {t(`monthlyIncome.${slice.title.basis === 'REALIZED' ? 'realized' : 'forecast'}`)}
                    </p>
                  )}
                </ChartTooltipPanel>
              )}
            />
          )}
          {(gaps.length > 0 || negative.length > 0) && (
            <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              {negative.length > 0 && <p>{t('monthlyIncome.negative', { names: negative.join(', ') })}</p>}
              {gaps.length > 0 && (
                <>
                  <p>{t('monthlyIncome.partial')}</p>
                  <ul>
                    {gaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </>
      )}
    </WidgetCard>
  );
}
