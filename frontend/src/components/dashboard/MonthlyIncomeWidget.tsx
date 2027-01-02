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
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import type { BrMonthlyIncome } from '@/types/br-position';
import { BR_PRODUCTS, type BrProduct } from '@/types/br-asset';
import { IncomeDonut, type IncomeDonutSlice } from './IncomeDonut';
import { WidgetCard, WidgetConfigRow, WidgetMessage } from './WidgetCard';
import { MONTHLY_INCOME_DEFAULT, type MonthlyIncomeConfig } from './widget-config';

const WIDGET_ID = 'monthly-income';
const INDEXES = ['cdi', 'ipca', 'selic'] as const;
const NO_TITLES: BrMonthlyIncome[] = [];
/** Income sources with their own slice; the rest share one. */
const SOURCE_SLICES = 5;
const TITLE_TYPES = [...BR_PRODUCTS, null] as const;
const typeKey = (product: BrProduct | null) => product ?? 'other';
/** One colour per type of title, the same whatever is held. */
const typeColour = (product: BrProduct | null) =>
  product ? CHART_COLOURS[BR_PRODUCTS.indexOf(product)] : CHART_COLOURS[CHART_COLOURS.length - 1];
const REST_COLOUR = CHART_COLOURS[CHART_COLOURS.length - 1];

interface MonthlyIncomeWidgetProps {
  widgetId?: string;
  scheduledTransactions: ScheduledTransaction[];
  isLoading: boolean;
  /** The scheduled transactions request failed: the month would look complete without them. */
  scheduledError?: boolean;
}

interface IncomeLine {
  key: string;
  name: string;
  value: number;
}

interface TitleLine extends IncomeLine {
  product: BrProduct | null;
  /** This month's yield, in percent. */
  percent: number | null;
}

/** The first and last day of the month `today` (yyyy-MM-dd) is in. */
function monthBounds(today: string) {
  const month = today.slice(0, 7);
  const [year, number] = month.split('-').map(Number);
  const last = String(new Date(year, number, 0).getDate()).padStart(2, '0');
  return { month, start: `${month}-01`, end: `${month}-${last}` };
}

/**
 * This month's income: a donut of the titles' net yield (server-computed,
 * specification 13) by type of title, each title listed with its value, yield
 * and share, and everything posted or scheduled besides as one figure. A title
 * held in two places is one line. With no title the donut draws the income
 * sources instead.
 */
export function MonthlyIncomeWidget({
  widgetId = WIDGET_ID,
  scheduledTransactions,
  isLoading,
  scheduledError = false,
}: MonthlyIncomeWidgetProps) {
  const t = useTranslations('dashboard');
  const tb = useTranslations('brInvestments');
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

  const { titleLines, sourceLines, total, titlesTotal, sourcesTotal, gaps, negative, options } = useMemo(() => {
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

    const byName = new Map<string, TitleLine & { amount: number; base: number | null }>();
    const losses: string[] = [];
    for (const title of titles) {
      if (title.amount === null) {
        reasons.push(`${title.name}: ${t(`monthlyIncome.missing.${title.missing ?? 'balance'}`)}`);
        continue;
      }
      const value = into(title.amount, title.currencyCode);
      if (value === null) continue;
      if (value < 0) losses.push(title.name);
      // The same title bought twice or held in two accounts is one line, its
      // yield the whole amount over the whole base.
      const key = `${typeKey(title.product)}|${title.currencyCode}|${title.name}`;
      const held = byName.get(key);
      const amount = sumMoney([held?.amount ?? 0, title.amount]);
      const base =
        title.base === null || (held && held.base === null) ? null : sumMoney([held?.base ?? 0, title.base]);
      byName.set(key, {
        key,
        name: title.name,
        product: title.product,
        amount,
        base,
        value: sumMoney([held?.value ?? 0, value]),
        percent: base !== null && base > 0 ? (amount / base) * 100 : null,
      });
    }
    const yields: TitleLine[] = [...byName.values()];

    const left = new Set(excluded);
    const sources: IncomeLine[] = [...income]
      .filter(([key]) => !left.has(key))
      .map(([key, item]) => ({ key, name: item.name, value: item.value }));
    for (const code of missingCurrencies) reasons.push(`${code}: ${t('monthlyIncome.missing.exchange')}`);

    const yieldSum = sumMoney(yields.map((line) => line.value));
    const sourceSum = sumMoney(sources.map((line) => line.value));
    return {
      titleLines: yields.sort((a, b) => b.value - a.value),
      sourceLines: sources.sort((a, b) => b.value - a.value),
      titlesTotal: yieldSum,
      sourcesTotal: sourceSum,
      total: {
        value: sumMoney([sourceSum, yieldSum]),
        missingCurrencies: [...missingCurrencies],
        excludedCount: reasons.length,
      },
      gaps: reasons,
      negative: losses,
      options: [...income].map(([value, item]) => ({ value, label: item.name })),
    };
  }, [report.data, categories.data, excluded, titles, scheduledTransactions, scheduledError, start, end, currency, convert, t]);

  const bases = new Set(titles.filter((title) => title.amount !== null).map((title) => title.basis));
  const basis =
    bases.size === 2 ? 'mixed' : bases.has('REALIZED') ? 'realized' : bases.has('FORECAST') ? 'forecast' : null;
  const loading = isLoading || report.isLoading || investments.isLoading || categories.isLoading;
  const marked = (value: string) => (
    <PartialTotal total={total} displayCurrency={currency} explanation={gaps.join('; ')}>
      {value}
    </PartialTotal>
  );
  const byTitle = titleLines.length > 0;
  // A donut draws parts of a whole, so only what is positive is a slice.
  const drawn = (byTitle ? titleLines : sourceLines).filter((line) => line.value > 0);
  const drawnTotal = sumMoney(drawn.map((line) => line.value));
  const shareOf = (value: number) => formatPercent((value / drawnTotal) * 100, 0);
  // The list names the titles type by type, largest first within each.
  const groups = TITLE_TYPES.map((product) => ({
    product,
    lines: titleLines.filter((line) => line.product === product),
  })).filter((group) => group.lines.length > 0);
  const slice = (key: string, name: string, value: number, color: string): IncomeDonutSlice => ({
    key,
    name,
    value,
    color,
    share: shareOf(value),
    amount: formatCurrency(value, currency),
  });
  const typeName = (product: BrProduct | null) =>
    product ? tb(`product.${product}`) : t('monthlyIncome.otherTitles');
  const sourceColour = new Map(
    drawn.map((line, index) => [line.key, index < SOURCE_SLICES ? CHART_COLOURS_INCOME[index] : REST_COLOUR]),
  );
  const rest = drawn.slice(SOURCE_SLICES);
  const slices: IncomeDonutSlice[] = byTitle
    ? groups.flatMap((group) => {
        const value = sumMoney(group.lines.map((line) => Math.max(line.value, 0)));
        return value > 0
          ? [slice(typeKey(group.product), typeName(group.product), value, typeColour(group.product))]
          : [];
      })
    : [
        ...drawn
          .slice(0, SOURCE_SLICES)
          .map((line) => slice(line.key, line.name, line.value, sourceColour.get(line.key) ?? REST_COLOUR)),
        ...(rest.length > 0
          ? [
              slice(
                'rest',
                t('monthlyIncome.rest', { count: rest.length }),
                sumMoney(rest.map((line) => line.value)),
                REST_COLOUR,
              ),
            ]
          : []),
      ];
  const dot = (color: string) => (
    <span aria-hidden="true" className="h-2 w-2 flex-shrink-0 rounded-sm" style={{ backgroundColor: color }} />
  );
  const money = (value: number) => (
    <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
      {formatCurrency(value, currency)}
    </span>
  );
  const titleRow = (line: TitleLine) => (
    <li key={line.key} className="flex items-center gap-2 py-1 pl-4">
      <span className="min-w-0 flex-1 truncate" title={line.name}>
        {line.name}
      </span>
      {money(line.value)}
      <span className="w-14 text-right tabular-nums text-green-600 dark:text-green-400">
        {line.percent === null ? '—' : formatPercent(line.percent, 2)}
      </span>
      <span className="w-10 text-right tabular-nums">{line.value > 0 ? shareOf(line.value) : '—'}</span>
    </li>
  );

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
          {!byTitle && sourceLines.length === 0 ? (
            <WidgetMessage>{t('monthlyIncome.empty')}</WidgetMessage>
          ) : (
            <div className="text-sm text-gray-700 dark:text-gray-300">
              <p className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
                {marked(formatCurrency(total.value, currency))}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('monthlyIncome.total')}</p>
              {slices.length > 0 && (
                <IncomeDonut
                  slices={slices}
                  label={t('monthlyIncome.title')}
                  centerLabel={t(byTitle ? 'monthlyIncome.titles' : 'monthlyIncome.sources')}
                  centerValue={formatCurrencyTight(byTitle ? titlesTotal : sourcesTotal, currency)}
                />
              )}
              {byTitle ? (
                <>
                  <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">{t('monthlyIncome.legend')}</p>
                  <div aria-hidden="true" className="flex gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span className="flex-1">{t('monthlyIncome.columnTitle')}</span>
                    <span>{t('monthlyIncome.columnValue')}</span>
                    <span className="w-14 text-right">{t('monthlyIncome.columnYield')}</span>
                    <span className="w-10 text-right">{t('monthlyIncome.columnShare')}</span>
                  </div>
                  {groups.map((group) => (
                    <div key={typeKey(group.product)} className="mt-2">
                      <p className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
                        {dot(typeColour(group.product))}
                        {typeName(group.product)}
                      </p>
                      <ul>{group.lines.map(titleRow)}</ul>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 font-medium text-gray-900 dark:border-gray-700 dark:text-gray-100">
                    <span>{t('monthlyIncome.otherIncome')}</span>
                    <span className="tabular-nums">{formatCurrency(sourcesTotal, currency)}</span>
                  </div>
                </>
              ) : (
                <ul>
                  {sourceLines.map((line) => (
                    <li key={line.key} className="flex items-center gap-2 py-1">
                      {dot(sourceColour.get(line.key) ?? REST_COLOUR)}
                      <span className="min-w-0 flex-1 truncate" title={line.name}>
                        {line.name}
                      </span>
                      {money(line.value)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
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
