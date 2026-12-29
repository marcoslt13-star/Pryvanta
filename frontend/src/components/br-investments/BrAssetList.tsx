'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { DensityToggleBar } from '@/components/ui/DensityToggle';
import { EmptyState } from '@/components/ui/EmptyState';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { SortableTh, TABLE_BODY_CLASS, TABLE_CLASS, Th } from '@/components/ui/Table';
import { RowActions } from '@/components/ui/row-actions/RowActions';
import { RowActionSheet } from '@/components/ui/row-actions/RowActionSheet';
import type { RowAction } from '@/components/ui/row-actions/rowAction';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useLongPress } from '@/hooks/useLongPress';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { SortDirection } from '@/hooks/useSortableTable';
import { useTableDensity } from '@/hooks/useTableDensity';
import { brRatePlaces } from '@/lib/br-asset-form';
import type { BrTitleSummary } from '@/lib/br-title-summary';
import { preferredCurrency } from '@/lib/default-currency';
import { withCurrencyCode } from '@/lib/format';
import { useDensityPreference } from '@/store/densityStore';
import { usePreferencesStore } from '@/store/preferencesStore';
import { BrAsset } from '@/types/br-asset';

export type BrAssetSortField =
  | 'symbol'
  | 'name'
  | 'type'
  | 'quantity'
  | 'value'
  | 'issuer'
  | 'currency'
  | 'rate'
  | 'maturity';

export interface BrAssetRow extends BrTitleSummary {
  issuer: string;
}

interface BrAssetListProps {
  rows: readonly BrAssetRow[];
  isFiltered: boolean;
  sortField: BrAssetSortField;
  sortDirection: SortDirection;
  onSort: (field: BrAssetSortField) => void;
  onEdit: (asset: BrAsset) => void;
  onDelete: (asset: BrAsset) => void;
}

export function BrAssetList({
  rows,
  isFiltered,
  sortField,
  sortDirection,
  onSort,
  onEdit,
  onDelete,
}: BrAssetListProps) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const { formatDate } = useDateFormat();
  const { formatCurrency, formatNumber, formatShareQuantity } = useNumberFormat();
  const defaultCurrency = usePreferencesStore((s) => preferredCurrency(s.preferences?.defaultCurrency));
  const { density } = useDensityPreference('brAssets');
  const { cellPadding, headerPadding } = useTableDensity(density);
  const [sheetAsset, setSheetAsset] = useState<BrAsset | null>(null);
  const { getRowHandlers } = useLongPress<BrAsset>({
    onLongPress: setSheetAsset,
    onClick: onEdit,
  });

  const actionsFor = (asset: BrAsset): RowAction[] => [
    { key: 'edit', label: tc('actions.edit'), icon: 'edit', tone: 'primary', onClick: () => onEdit(asset) },
    {
      key: 'delete',
      label: tc('actions.delete'),
      icon: 'delete',
      tone: 'delete',
      destructive: true,
      onClick: () => onDelete(asset),
    },
  ];

  if (rows.length === 0) {
    return (
      <EmptyState
        title={t(isFiltered ? 'list.noMatch' : 'list.empty')}
        help="brInvestmentAssets"
      />
    );
  }

  const sortProps = { sortField, sortDirection, onSort };
  const cell = `${cellPadding} text-sm`;
  const muted = 'text-gray-500 dark:text-gray-400';
  const main = 'text-gray-900 dark:text-gray-100';
  const unknown = <span className="text-amber-700 dark:text-amber-300">{t('positions.unknown')}</span>;

  return (
    <>
      <DensityToggleBar view="brAssets" />
      <div className="overflow-x-auto">
        <table className={TABLE_CLASS}>
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              <SortableTh {...sortProps} field="symbol" className={`${headerPadding} hidden sm:table-cell`}>
                {t('list.symbol')}
              </SortableTh>
              <SortableTh {...sortProps} field="name" className={headerPadding}>
                {t('field.name')}
              </SortableTh>
              <SortableTh {...sortProps} field="type" className={`${headerPadding} hidden sm:table-cell`}>
                {t('field.product')}
              </SortableTh>
              <SortableTh {...sortProps} field="quantity" align="right" className={`${headerPadding} hidden md:table-cell`}>
                {t('list.quantity')}
              </SortableTh>
              <SortableTh
                {...sortProps}
                field="value"
                align="right"
                className={headerPadding}
                adornment={<InfoTooltip text={t('list.valueHelp')} align="right" usePortal />}
              >
                {t('list.value')}
              </SortableTh>
              <SortableTh {...sortProps} field="issuer" className={`${headerPadding} hidden lg:table-cell`}>
                {t('list.issuer')}
              </SortableTh>
              <SortableTh {...sortProps} field="currency" className={`${headerPadding} hidden lg:table-cell`}>
                {t('list.currency')}
              </SortableTh>
              <SortableTh {...sortProps} field="rate" className={`${headerPadding} hidden md:table-cell`}>
                {t('list.rate')}
              </SortableTh>
              <SortableTh {...sortProps} field="maturity" className={`${headerPadding} hidden md:table-cell`}>
                {t('field.maturityDate')}
              </SortableTh>
              <Th align="right" className={`${headerPadding} hidden sm:table-cell`}>
                {t('list.actions')}
              </Th>
            </tr>
          </thead>
          <tbody className={TABLE_BODY_CLASS}>
            {rows.map(({ asset, quantity, value, issuer, isActive }, index) => (
              <tr
                key={asset.id}
                {...getRowHandlers(asset)}
                className={`cursor-pointer select-none ${HOVER_ROW_ON_CARD} ${isActive ? '' : 'opacity-60'} ${
                  density !== 'normal' && index % 2 === 1 ? 'bg-gray-50 dark:bg-table-stripe-dark' : ''
                }`}
              >
                <td className={`${cell} hidden sm:table-cell whitespace-nowrap font-medium ${main}`}>
                  {asset.code || '-'}
                </td>
                <td className={`${cell} ${main}`}>
                  <span className="block break-words">{asset.name}</span>
                  <span className={`block text-xs sm:hidden ${muted}`}>{t(`product.${asset.product}`)}</span>
                </td>
                <td className={`${cell} hidden sm:table-cell ${muted}`}>{t(`product.${asset.product}`)}</td>
                <td className={`${cell} hidden md:table-cell text-right whitespace-nowrap ${main}`}>
                  {quantity === null ? '-' : formatShareQuantity(quantity)}
                </td>
                <td className={`${cell} text-right whitespace-nowrap ${main}`}>
                  {value === null
                    ? unknown
                    : withCurrencyCode(
                        formatCurrency(value, asset.currencyCode),
                        asset.currencyCode,
                        defaultCurrency,
                      )}
                </td>
                <td className={`${cell} hidden lg:table-cell ${muted}`}>{issuer || '-'}</td>
                <td className={`${cell} hidden lg:table-cell ${muted}`}>{asset.currencyCode}</td>
                <td className={`${cell} hidden md:table-cell whitespace-nowrap ${main}`}>
                  {asset.rateForm && typeof asset.contractedRate === 'number'
                    ? t(`rateShow.${asset.rateForm}`, {
                        rate: formatNumber(asset.contractedRate, brRatePlaces(asset.contractedRate)),
                      })
                    : '-'}
                </td>
                <td className={`${cell} hidden md:table-cell whitespace-nowrap ${main}`}>
                  {asset.maturityDate ? formatDate(asset.maturityDate) : '-'}
                </td>
                <td
                  className={`${cellPadding} hidden sm:table-cell text-right`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <RowActions actions={actionsFor(asset)} density={density} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <RowActionSheet
        isOpen={sheetAsset !== null}
        title={sheetAsset?.name ?? ''}
        actions={sheetAsset ? actionsFor(sheetAsset) : []}
        onClose={() => setSheetAsset(null)}
      />
    </>
  );
}
