'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { RowActions } from '@/components/ui/row-actions/RowActions';
import { RowActionSheet } from '@/components/ui/row-actions/RowActionSheet';
import type { RowAction } from '@/components/ui/row-actions/rowAction';
import { useLongPress } from '@/hooks/useLongPress';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { brIssuerOf, brRatePlaces } from '@/lib/br-asset-form';
import { BrAsset } from '@/types/br-asset';

interface BrAssetListProps {
  assets: readonly BrAsset[];
  isFiltered: boolean;
  onEdit: (asset: BrAsset) => void;
  onDelete: (asset: BrAsset) => void;
}

export function BrAssetList({ assets, isFiltered, onEdit, onDelete }: BrAssetListProps) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const { formatDate } = useDateFormat();
  const { formatNumber } = useNumberFormat();
  const rateOf = (asset: BrAsset): string =>
    asset.rateForm && typeof asset.contractedRate === 'number'
      ? t(`rateShow.${asset.rateForm}`, {
          rate: formatNumber(asset.contractedRate, brRatePlaces(asset.contractedRate)),
        })
      : '';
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

  if (assets.length === 0) {
    return (
      <EmptyState
        title={t(isFiltered ? 'list.noMatch' : 'list.empty')}
        help="brInvestmentAssets"
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className={TABLE_CLASS}>
        <thead className="bg-gray-50 dark:bg-gray-800">
          <tr>
            <Th>{t('field.name')}</Th>
            <Th className="hidden sm:table-cell">{t('field.product')}</Th>
            <Th className="hidden sm:table-cell">{t('list.rate')}</Th>
            <Th className="hidden lg:table-cell">{t('list.issuer')}</Th>
            <Th className="hidden md:table-cell">{t('field.maturityDate')}</Th>
            <Th align="right" className="hidden sm:table-cell">
              {t('list.actions')}
            </Th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {assets.map((asset) => (
            <tr
              key={asset.id}
              {...getRowHandlers(asset)}
              className={`cursor-pointer select-none ${HOVER_ROW_ON_CARD}`}
            >
              <Td>
                <span className="block break-words">{asset.name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-2 sm:hidden">
                  <Badge variant="blue">{t(`product.${asset.product}`)}</Badge>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{rateOf(asset)}</span>
                </span>
              </Td>
              <Td className="hidden sm:table-cell">
                <Badge variant="blue">{t(`product.${asset.product}`)}</Badge>
              </Td>
              <Td className="hidden sm:table-cell whitespace-nowrap">
                {rateOf(asset) || (
                  <span className="text-gray-400 dark:text-gray-500">{t('list.noRate')}</span>
                )}
              </Td>
              <Td className="hidden lg:table-cell">{brIssuerOf(asset)}</Td>
              <Td className="hidden md:table-cell whitespace-nowrap">
                {asset.maturityDate ? (
                  formatDate(asset.maturityDate)
                ) : (
                  <span className="text-gray-400 dark:text-gray-500">{t('list.noMaturity')}</span>
                )}
              </Td>
              <Td align="right" className="hidden sm:table-cell" onClick={(e) => e.stopPropagation()}>
                <RowActions actions={actionsFor(asset)} density="normal" />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
      <RowActionSheet
        isOpen={sheetAsset !== null}
        title={sheetAsset?.name ?? ''}
        actions={sheetAsset ? actionsFor(sheetAsset) : []}
        onClose={() => setSheetAsset(null)}
      />
    </div>
  );
}
