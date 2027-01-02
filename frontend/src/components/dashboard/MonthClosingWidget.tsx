'use client';

import { useTranslations } from 'next-intl';
import { budgetsApi } from '@/lib/budgets';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useReportData } from '@/hooks/useReportData';
import { sumMoney } from '@/lib/format';
import { clamp } from '@/lib/clamp';
import { UnknownAmount } from '@/components/ui/UnknownAmount';
import type { MonthClosing, MonthClosingCategory } from '@/types/budget';
import { MonthClosingChart } from './MonthClosingChart';
import { WidgetCard, WidgetMessage } from './WidgetCard';

const WIDGET_ID = 'month-closing';
/** Categories drawn on their own; the rest share one line. */
const SHOWN_CATEGORIES = 4;

interface MonthClosingWidgetProps {
  widgetId?: string;
  isLoading: boolean;
}

/**
 * Whether this month's income pays this month's bills: the result, the day the
 * spending passes the income, and each category against its limit. Every figure
 * is the server's (`GET /budgets/month-closing`).
 */
export function MonthClosingWidget({ widgetId = WIDGET_ID, isLoading }: MonthClosingWidgetProps) {
  const t = useTranslations('dashboard');
  const { data, error, isLoading: loading } = useReportData(
    () => (isLoading ? Promise.resolve(null) : budgetsApi.getMonthClosing()),
    [isLoading],
  );

  return (
    <WidgetCard
      title={t('monthClosing.title')}
      titleHref="/bills"
      widgetId={widgetId}
      headerRight={
        data && (
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {t('monthClosing.day', {
              day: Number(data.today.slice(8)),
              count: data.daysInMonth - Number(data.today.slice(8)),
            })}
          </span>
        )
      }
    >
      {error ? (
        <WidgetMessage>{t('monthClosing.loadFailed')}</WidgetMessage>
      ) : isLoading || loading || !data ? (
        <div className="flex-1 min-h-[260px] animate-pulse skeleton-shimmer rounded-md bg-gray-100 dark:bg-gray-700/50" />
      ) : data.income.total === 0 && data.expense.total === 0 ? (
        <WidgetMessage>{t('monthClosing.empty')}</WidgetMessage>
      ) : (
        <Figures data={data} />
      )}
    </WidgetCard>
  );
}

function Figures({ data }: { data: MonthClosing }) {
  const t = useTranslations('dashboard');
  const { formatCurrency } = useNumberFormat();
  const money = (value: number) => formatCurrency(value, data.currency);
  const figure = (value: number | null) => (value === null ? <UnknownAmount /> : money(value));

  const state =
    data.result === null ? 'unknown' : data.result < 0 ? 'short' : data.result > 0 ? 'over' : 'even';
  const tone = {
    short: 'text-red-600 dark:text-red-400',
    over: 'text-green-600 dark:text-green-400',
    even: 'text-amber-600 dark:text-amber-400',
    unknown: 'text-gray-500 dark:text-gray-400',
  }[state];

  const shown = data.categories.slice(0, SHOWN_CATEGORIES);
  const rest = data.categories.slice(SHOWN_CATEGORIES);
  const scale = Math.max(
    0,
    ...shown.map((c) => Math.max(c.knownTotal, c.limit ?? 0)),
  );
  const nameOf = (c: MonthClosingCategory) => c.name ?? t('monthClosing.uncategorized');
  const above = data.categories.filter(
    (c) => c.total !== null && c.limit !== null && c.total > c.limit,
  );
  const restTotal = rest.some((c) => c.total === null)
    ? null
    : sumMoney(rest.map((c) => c.knownTotal));

  return (
    <div className="text-sm text-gray-700 dark:text-gray-300">
      <p className={tone}>{t(`monthClosing.${state}`)}</p>
      {data.result !== null && (
        <p className={`text-3xl font-semibold tabular-nums ${tone}`}>{money(Math.abs(data.result))}</p>
      )}
      <dl className="mt-1 flex flex-wrap gap-x-4 text-xs text-gray-500 dark:text-gray-400">
        {(
          [
            ['income', data.income.total],
            ['paid', data.expense.paid],
            ['pending', data.expense.pending],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="flex gap-1">
            <dt>{t(`monthClosing.${key}`)}</dt>
            <dd className="font-medium tabular-nums text-gray-900 dark:text-gray-100">{figure(value)}</dd>
          </div>
        ))}
      </dl>

      {data.expense.overdue !== null && data.expense.overdue > 0 && (
        <p role="note" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {t('monthClosing.overdue', { amount: money(data.expense.overdue) })}
        </p>
      )}
      {data.missing.schedules.length > 0 && (
        <p role="note" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {t('monthClosing.noAmount', { names: data.missing.schedules.join(', ') })}
        </p>
      )}
      {data.missing.currencies.length > 0 && (
        <p role="note" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {t('monthClosing.noRate', { pairs: data.missing.currencies.join(', ') })}
        </p>
      )}

      {data.income.total !== null && data.expense.total !== null && (
        <>
          <p className="mt-3 font-medium text-gray-900 dark:text-gray-100">
            {data.runOutDay === null
              ? t('monthClosing.covers')
              : t('monthClosing.runsOut', { day: data.runOutDay })}
          </p>
          <MonthClosingChart
            data={data}
            incomeTotal={data.income.total}
            expenseTotal={data.expense.total}
            labels={{
              chart: t('monthClosing.chartLabel', { income: money(data.income.total) }),
              income: t('monthClosing.incomeLine', { amount: money(data.income.total) }),
              today: t('monthClosing.today'),
              total: money(data.expense.total),
            }}
          />
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('monthClosing.chartLegend')}</p>
        </>
      )}

      {data.categories.length > 0 && (
        <>
          <p className="mt-4 font-medium text-gray-900 dark:text-gray-100">{t('monthClosing.problem')}</p>
          {above.length > 0 && (
            <p className="text-red-600 dark:text-red-400">
              {t('monthClosing.overLimit', { names: above.map(nameOf).join(', ') })}
            </p>
          )}
          <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">{t('monthClosing.barLegend')}</p>
          <ul>
            {shown.map((category) => (
              <CategoryBar
                key={category.key}
                category={category}
                name={nameOf(category)}
                scale={scale}
                money={money}
              />
            ))}
            {rest.length > 0 && (
              <li className="flex justify-between py-1">
                <span>{t('monthClosing.others', { count: rest.length })}</span>
                <span className="tabular-nums">{figure(restTotal)}</span>
              </li>
            )}
          </ul>
        </>
      )}

      {data.budgetLimitTotal !== null &&
        data.income.total !== null &&
        data.budgetLimitTotal > data.income.total && (
          <p role="note" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            {t('monthClosing.limitsAboveIncome', { limits: money(data.budgetLimitTotal) })}
          </p>
        )}
    </div>
  );
}

function CategoryBar({
  category,
  name,
  scale,
  money,
}: {
  category: MonthClosingCategory;
  name: string;
  scale: number;
  money: (value: number) => string;
}) {
  const t = useTranslations('dashboard');
  const { total, limit, paid, pending, knownTotal } = category;
  const over = total !== null && limit !== null && total > limit;
  const width = (value: number) => `${clamp(scale > 0 ? (value / scale) * 100 : 0, 0, 100)}%`;
  const fill = over ? 'bg-red-500' : 'bg-blue-500';
  const difference =
    total === null || limit === null ? null : sumMoney([total, -limit]);

  return (
    <li className="py-1.5">
      <div className="flex justify-between gap-2">
        <span className="min-w-0 truncate" title={name}>
          {name}
        </span>
        <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
          {total === null ? <UnknownAmount /> : money(total)}
        </span>
      </div>
      <div className="relative my-1 h-2 rounded-sm bg-gray-100 dark:bg-gray-700" aria-hidden="true">
        <div className="flex h-full">
          <div className={`h-full ${fill}`} style={{ width: width(paid ?? knownTotal) }} />
          <div className={`h-full opacity-40 ${fill}`} style={{ width: width(pending ?? 0) }} />
        </div>
        {limit !== null && (
          <div
            className="absolute -top-0.5 h-3 w-0.5 bg-gray-900 dark:bg-gray-100"
            style={{ left: width(limit) }}
          />
        )}
      </div>
      {difference !== null && (
        <span
          className={`text-xs ${over ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}
        >
          {difference > 0
            ? t('monthClosing.above', { amount: money(difference) })
            : difference < 0
              ? t('monthClosing.below', { amount: money(-difference) })
              : t('monthClosing.atLimit')}
        </span>
      )}
    </li>
  );
}
