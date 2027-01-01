'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import { BrPosition } from '@/types/br-position';

interface Props {
  positions: BrPosition[];
  assets: BrAsset[];
  accounts: Account[];
  onUndo: (loadId: string, name: string) => void;
  onEdit: (loadId: string) => void;
}

const MARK = 'block text-xs text-gray-500 dark:text-gray-400';

/** The purchases of each title, as informed. No figure is derived here. */
export function BrPositionList({ positions, assets, accounts, onUndo, onEdit }: Props) {
  const t = useTranslations('brInvestments');
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();

  return (
    <div className="space-y-6">
      {assets.map((asset) => {
        const rows = positions.filter((position) => position.assetId === asset.id);
        if (rows.length === 0) return null;
        const money = (value: number | null) =>
          value === null ? (
            <span className="text-gray-400 dark:text-gray-500">{t('positions.unknown')}</span>
          ) : (
            formatCurrency(value, asset.currencyCode)
          );
        const loads = new Map(rows.map((row) => [row.loadId, row]));
        return (
          <section key={asset.id} className={`${CARD_CLASS} overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-2 p-4">
              <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                {asset.name}
              </h2>
              <Badge>{t(`product.${asset.product}`)}</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className={TABLE_CLASS}>
                <thead>
                  <tr>
                    <Th>{t('positions.date')}</Th>
                    <Th>{t('positions.account')}</Th>
                    <Th align="right">{t('positions.cost')}</Th>
                    <Th align="right">{t('positions.gross')}</Th>
                    <Th align="right">{t('positions.net')}</Th>
                    <Th>{t('positions.balanceDate')}</Th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY_CLASS}>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <Td>
                        {row.applicationDate
                          ? formatDate(row.applicationDate)
                          : t('positions.aggregate')}
                      </Td>
                      <Td>{accounts.find((account) => account.id === row.accountId)?.name}</Td>
                      <Td align="right">{money(row.amount)}</Td>
                      <Td align="right">{money(row.valuation?.grossBalance ?? null)}</Td>
                      <Td align="right">
                        {money(row.valuation?.netBalance ?? null)}
                        {row.valuation?.source === 'TREASURY' && row.valuation.netBalance !== null && (
                          <span className={MARK}>{t('treasury.estimated')}</span>
                        )}
                      </Td>
                      <Td>
                        {row.valuation ? formatDate(row.valuation.valuationDate) : null}
                        {row.valuation?.source === 'TREASURY' && (
                          <span className={MARK}>{t('treasury.automatic')}</span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="p-4 space-y-2">
              {[...loads].map(([loadId, row]) =>
                loadId === null ? null : (
                  <li key={loadId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      {row.interestReceived !== null &&
                        t('positions.interest', {
                          amount: formatCurrency(row.interestReceived, asset.currencyCode),
                        })}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => onEdit(loadId)}>
                        {t('positions.edit')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => onUndo(loadId, asset.name)}>
                        {t('positions.undo')}
                      </Button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
