'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { CAPTION_CLASS, CellLabel, PHONE_HEADER_CLASS } from '@/components/ui/Table';
import { SortableHeader } from '@/components/ui/SortableHeader';
import { ALIGNED_TABLE_CLASS, HoldingsColumns } from '@/components/investments/HoldingsColumns';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useSortableTable } from '@/hooks/useSortableTable';
import { brRatePlaces } from '@/lib/br-asset-form';
import { brStatementLayout } from '@/lib/br-statement';
import { brTitlesTotals } from '@/lib/br-titles';
import { gainLossColor, moneyDecimalsForCurrency, sumMoney } from '@/lib/format';
import { compareKnown } from '@/lib/helpers/compare-known';
import type { HoldingsColumn } from '@/lib/holdings-phone-grid';
import type { AccountHoldings, BrTitleValue } from '@/types/investment';

type BrSortField = 'symbol' | 'costBasis' | 'mktValue' | 'netValue' | 'gainLoss' | 'yearly' | 'portfolioPercent';

const SORT_VALUE: Record<BrSortField, (t: BrTitleValue) => string | number | null> = {
  symbol: (t) => t.name,
  costBasis: (t) => t.principal,
  mktValue: (t) => t.gross,
  netValue: (t) => t.net,
  gainLoss: (t) => t.netProfit,
  yearly: (t) => t.yearlyPercent,
  portfolioPercent: (t) => t.gross,
};

const FIGURE =
  'p-0 text-left text-xs sm:table-cell sm:whitespace-nowrap sm:px-4 sm:py-3 sm:text-right sm:text-sm';
const HEADER =
  'px-1.5 sm:px-4 py-2 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider';
const ROW = 'grid grid-cols-2 items-start gap-x-3 gap-y-1.5 px-4 py-3 sm:table-row sm:p-0';
const SUB = 'block text-xs font-normal text-gray-500 dark:text-gray-400';
const PARTIAL = 'block text-xs font-normal text-amber-700 dark:text-amber-300';
const NAME_CELL = 'col-span-2 p-0 sm:table-cell sm:px-6 sm:py-3';

interface Props {
  account: AccountHoldings;
  hidden: ReadonlySet<string>;
  /** The account total with cash, as the server rounded it. */
  totalValue: number;
  formatAccount: (value: number | null) => string;
  portfolioPercent: (value: number | null) => string;
  onCashClick: (cashAccountId: string) => void;
}

/** The positions of an account of Brazilian titles, with what each really earned. */
export function BrAccountTable({
  account,
  hidden,
  totalValue,
  formatAccount,
  portfolioPercent,
  onCashClick,
}: Props) {
  const t = useTranslations('brInvestments');
  const ti = useTranslations('investments');
  const { formatDate } = useDateFormat();
  const { formatNumber, formatSignedPercent } = useNumberFormat();
  const { sortField, sortDirection, setSort } = useSortableTable<BrSortField>(
    'investments.brTitles.sort',
    { field: 'mktValue', direction: 'desc' },
  );

  const titles = account.brTitles ?? [];
  const places = moneyDecimalsForCurrency(account.currencyCode);
  const totals = brTitlesTotals(titles, places);
  const cash = account.cashBalance;
  const isVisible = (id: HoldingsColumn) => !hidden.has(id);

  const columns: { field: BrSortField; label: string; hide?: HoldingsColumn }[] = [
    { field: 'symbol', label: ti('groupedHoldings.symbolColumn') },
    { field: 'yearly', label: t('holdings.yearlyColumn') },
    { field: 'netValue', label: t('holdings.netColumn') },
    { field: 'costBasis', label: ti('groupedHoldings.costBasisColumn'), hide: 'costBasis' },
    { field: 'mktValue', label: ti('groupedHoldings.mktValueColumn'), hide: 'mktValue' },
    { field: 'gainLoss', label: ti('groupedHoldings.gainLossColumn'), hide: 'gainLoss' },
    { field: 'portfolioPercent', label: ti('groupedHoldings.portfolioPercentColumn'), hide: 'portfolioPercent' },
  ];
  const visible = columns.filter((c) => !c.hide || isVisible(c.hide));

  // An unknown value sorts last in either direction.
  const sign = sortDirection === 'asc' ? 1 : -1;
  const value = SORT_VALUE[sortField] ?? SORT_VALUE.mktValue;
  const rows = [...titles].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
    return sign * compareKnown(av, bv) || compareKnown(a.name, b.name);
  });
  const handleSort = (field: BrSortField) =>
    setSort({ field, direction: field === sortField && sortDirection === 'asc' ? 'desc' : 'asc' });

  const header = (col: (typeof columns)[number], phone: boolean) => (
    <SortableHeader<BrSortField>
      key={col.field}
      field={col.field}
      sortField={sortField}
      sortDirection={sortDirection}
      onSort={handleSort}
      align={!phone && col.field !== 'symbol' ? 'right' : undefined}
      className={phone ? PHONE_HEADER_CLASS : col.field === 'symbol' ? `${HEADER} !text-left sm:!px-6` : HEADER}
    >
      {col.label}
    </SortableHeader>
  );

  const cell = (label: string, content: React.ReactNode, extra = '') => (
    <td role="cell" className={`${FIGURE} ${extra || 'text-gray-900 dark:text-gray-100'}`}>
      <CellLabel className={CAPTION_CLASS}>{label}</CellLabel>
      {content}
    </td>
  );
  const percent = (fraction: number | null) =>
    fraction === null ? '-' : formatSignedPercent(fraction * 100);
  const missing = <span className="text-amber-700 dark:text-amber-300">{t('holdings.missing')}</span>;
  const without = (names: string[]) =>
    names.length > 0 ? <span className={PARTIAL}>{t('holdings.without', { names: names.join(', ') })}</span> : null;
  const gain = (amount: number, fraction: number | null) => (
    <span className={`block ${gainLossColor(amount)}`}>
      {formatAccount(amount)}
      <span className="block text-xs">
        {percent(fraction)} {t('holdings.netCaption')}
      </span>
    </span>
  );
  const label = (field: BrSortField) => columns.find((c) => c.field === field)!.label;

  return (
    <div className="overflow-x-auto">
      <table role="table" className={`block min-w-full sm:table ${ALIGNED_TABLE_CLASS}`}>
        <HoldingsColumns middle={3} hidden={hidden} />
        <thead role="rowgroup" className="block bg-gray-50 dark:bg-gray-700/50 sm:table-header-group">
          <tr role="row" className="flex flex-wrap gap-x-2 gap-y-1 px-2 py-2 sm:hidden">
            {visible.map((col) => header(col, true))}
          </tr>
          <tr role="row" className="hidden sm:table-row">
            {visible.flatMap((col) =>
              // The empty column stands where the other accounts show an average cost.
              col.field === 'netValue' ? [<th key="blank" />, header(col, false)] : [header(col, false)],
            )}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block divide-y divide-gray-100 dark:divide-gray-700/50 sm:table-row-group">
          {rows.map((title) => (
            <tr role="row" key={title.assetId} className={`${ROW} ${HOVER_ROW_ON_CARD}`}>
              <td role="cell" className={NAME_CELL}>
                <Link
                  href="/br-investments/positions"
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {title.name}
                </Link>
                <span className={SUB}>
                  {[
                    title.rateForm && title.contractedRate !== null
                      ? t(`rateShow.${title.rateForm}`, {
                          rate: formatNumber(title.contractedRate, brRatePlaces(title.contractedRate)),
                        })
                      : null,
                    title.maturityDate ? t('holdings.matures', { date: formatDate(title.maturityDate) }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {title.balanceDate && (
                  <span className={SUB}>{t('holdings.balanceOf', { date: formatDate(title.balanceDate) })}</span>
                )}
              </td>
              {cell(
                label('yearly'),
                <>
                  <span className={title.yearlyPercent === null ? '' : gainLossColor(title.yearlyPercent)}>
                    {percent(title.yearlyPercent)}
                  </span>
                  {title.yearlyPercent !== null && title.since && (
                    <span className={SUB}>{t('holdings.since', { date: formatDate(title.since) })}</span>
                  )}
                </>,
              )}
              <td role="cell" className="hidden sm:table-cell" />
              {cell(
                label('netValue'),
                title.net === null || title.gross === null ? (
                  missing
                ) : (
                  <>
                    {formatAccount(title.net)}
                    <span className={SUB}>
                      {title.product && brStatementLayout(title.product).derived === null
                        ? t('holdings.market', { amount: formatAccount(sumMoney([title.net, -title.gross], places)) })
                        : t('holdings.taxes', { amount: formatAccount(sumMoney([title.gross, -title.net], places)) })}
                    </span>
                  </>
                ),
              )}
              {isVisible('costBasis') && cell(label('costBasis'), formatAccount(title.principal))}
              {isVisible('mktValue') && cell(label('mktValue'), formatAccount(title.gross))}
              {isVisible('gainLoss') &&
                cell(
                  label('gainLoss'),
                  title.netProfit === null ? (
                    <span className="text-amber-700 dark:text-amber-300">{t('holdings.incomplete')}</span>
                  ) : (
                    <>
                      {gain(title.netProfit, title.totalPercent)}
                      {!!title.received && (
                        <span className={SUB}>
                          {t('holdings.received', { amount: formatAccount(title.received) })}
                        </span>
                      )}
                    </>
                  ),
                )}
              {isVisible('portfolioPercent') && cell(label('portfolioPercent'), portfolioPercent(title.gross))}
            </tr>
          ))}

          {cash !== 0 && (
            <tr role="row" className={ROW}>
              <td role="cell" className={NAME_CELL}>
                <button
                  onClick={() => account.cashAccountId && onCashClick(account.cashAccountId)}
                  className="text-left font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  title={ti('groupedHoldings.cashClickTitle')}
                >
                  {ti('groupedHoldings.cashLabel')}
                </button>
                <span className={SUB}>{ti('groupedHoldings.availableBalance')}</span>
              </td>
              {cell(label('yearly'), '-')}
              <td role="cell" className="hidden sm:table-cell" />
              {cell(label('netValue'), formatAccount(cash))}
              {isVisible('costBasis') && cell(label('costBasis'), formatAccount(cash))}
              {isVisible('mktValue') && cell(label('mktValue'), formatAccount(cash))}
              {isVisible('gainLoss') && cell(label('gainLoss'), '-')}
              {isVisible('portfolioPercent') && cell(label('portfolioPercent'), portfolioPercent(cash))}
            </tr>
          )}

          <tr role="row" className={`${ROW} bg-gray-50 dark:bg-gray-700/30 font-medium`}>
            <td role="cell" className={`${NAME_CELL} text-sm text-gray-700 dark:text-gray-300`}>
              {ti('groupedHoldings.accountTotal')}
            </td>
            {cell(label('yearly'), '-')}
            <td role="cell" className="hidden sm:table-cell" />
            {cell(
              label('netValue'),
              <>
                {formatAccount(sumMoney([totals.net, cash], places))}
                <span className={SUB}>{t('holdings.taxes', { amount: formatAccount(totals.taxes) })}</span>
                {without(totals.netWithout)}
              </>,
            )}
            {isVisible('costBasis') &&
              cell(
                label('costBasis'),
                formatAccount(account.costBasisWithCash ?? sumMoney([account.totalCostBasis, cash], places)),
              )}
            {isVisible('mktValue') && cell(label('mktValue'), formatAccount(totalValue))}
            {isVisible('gainLoss') &&
              cell(
                label('gainLoss'),
                <>
                  {totals.profitPercent === null ? '-' : gain(totals.profit, totals.profitPercent)}
                  {without(totals.profitWithout)}
                </>,
              )}
            {isVisible('portfolioPercent') && cell(label('portfolioPercent'), portfolioPercent(totalValue))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
