'use client';

import { useTranslations } from 'next-intl';
import { RowActions } from '@/components/ui/row-actions/RowActions';
import { useInvestmentActionInfo } from '@/components/investments/InvestmentTransactionListParts';
import type { BrEntryAction, BrTitleEntry } from '@/lib/br-title-entries';
import type { InvestmentAction } from '@/types/investment';
import type { DensityLevel } from '@/hooks/useTableDensity';

/** The register's action whose name and colour each entry takes. */
export const BR_REGISTER_ACTION: Partial<Record<BrEntryAction, InvestmentAction>> = {
  BUY: 'BUY',
  INTEREST: 'INTEREST',
  AMORTISATION: 'RETURN_OF_CAPITAL',
  REDEMPTION: 'REDEEM',
  MATURITY: 'REDEEM',
};

interface Props {
  entry: BrTitleEntry;
  accountName: string | undefined;
  cellPadding: string;
  density: DensityLevel;
  hidden: ReadonlySet<string>;
  hasActions: boolean;
  onEdit: (entry: BrTitleEntry) => void;
  onDelete: (entry: BrTitleEntry) => void;
  onReverse: (entry: BrTitleEntry) => void;
  formatDate: (date: string) => string;
  formatCurrency: (value: number, currencyCode?: string) => string;
  formatQuantity: (value: number) => string;
}

/** A title's entry as a row of the register, cell for cell. */
export function BrTransactionRow({
  entry,
  accountName,
  cellPadding,
  density,
  hidden,
  hasActions,
  onEdit,
  onDelete,
  onReverse,
  formatDate,
  formatCurrency,
  formatQuantity,
}: Props) {
  const tb = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const actionInfoFor = useInvestmentActionInfo();
  const registerAction = BR_REGISTER_ACTION[entry.action];
  const info = registerAction ? actionInfoFor(registerAction) : null;
  // A purchase entered as already held is not a buy: it is named as the opening.
  const openingLine = entry.opening && entry.action === 'BUY';
  const label = openingLine ? tb('opening.title') : (info?.label ?? tb(`entries.action.${entry.action}`));

  const text = `${cellPadding} whitespace-nowrap text-sm text-gray-900 dark:text-gray-100`;
  const sub = 'block text-xs text-gray-500 dark:text-gray-400';
  const money = (value: number | null) =>
    value === null ? '-' : formatCurrency(value, entry.currencyCode);

  return (
    <tr className="ui-register-row group bg-white dark:bg-gray-900">
      <td className={text}>{entry.date ? formatDate(entry.date) : '-'}</td>
      <td className={`${text} hidden lg:table-cell`}>{accountName || '-'}</td>
      <td className={`${cellPadding} whitespace-nowrap`}>
        <span className={`text-sm font-medium ${info?.color ?? 'text-gray-900 dark:text-gray-100'}`}>
          {label}
        </span>
        {entry.opening && !openingLine && density === 'normal' && <span className={sub}>{tb('entries.opening')}</span>}
      </td>
      <td className={cellPadding}>
        <div className="text-sm font-medium text-gray-900 dark:text-gray-100">{entry.name}</div>
        {density === 'normal' && entry.product && <span className={sub}>{tb(`product.${entry.product}`)}</span>}
      </td>
      {!hidden.has('shares') && (
        <td className={`${text} text-right hidden sm:table-cell`}>
          {entry.quantity === null ? '-' : formatQuantity(entry.quantity)}
        </td>
      )}
      {!hidden.has('price') && <td className={`${text} text-right hidden md:table-cell`}>{money(entry.price)}</td>}
      {!hidden.has('charges') && <td className={`${text} text-right hidden md:table-cell`}>{money(entry.charges)}</td>}
      <td className={`${text} ui-register-money text-right font-medium`}>
        {money(entry.total)}
        {entry.balance && entry.balance.netBalance !== null && (
          <span className={sub}>{tb('entries.net', { amount: money(entry.balance.netBalance) })}</span>
        )}
      </td>
      {!hidden.has('status') && <td className={`${text} text-center hidden lg:table-cell`}>-</td>}
      {hasActions && (
        <td className={`${cellPadding} whitespace-nowrap text-right text-sm hidden min-[480px]:table-cell sticky right-0 bg-white dark:bg-gray-900`}>
          {/* A movement is never edited, only reversed; what was entered as held or informed is. */}
          {entry.opening || entry.balance ? (
            <RowActions
              density={density}
              actions={[
                {
                  key: 'edit',
                  label: tc('actions.edit'),
                  icon: 'edit',
                  tone: 'primary',
                  onClick: () => onEdit(entry),
                },
                {
                  key: 'delete',
                  label: tc('actions.delete'),
                  icon: 'delete',
                  tone: 'delete',
                  destructive: true,
                  onClick: () => onDelete(entry),
                },
              ]}
            />
          ) : (
            <RowActions
              density={density}
              actions={[
                {
                  key: 'reverse',
                  label: tb('reversal.action'),
                  icon: 'reopen',
                  tone: 'delete',
                  destructive: true,
                  onClick: () => onReverse(entry),
                },
              ]}
            />
          )}
        </td>
      )}
    </tr>
  );
}
