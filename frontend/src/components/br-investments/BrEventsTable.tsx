'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { FormActions } from '@/components/ui/FormActions';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { BrAsset } from '@/types/br-asset';
import { BR_MOVEMENT_TYPES, BrPortfolioEvent } from '@/types/br-position';
import { useBrFigures } from './BrFigure';

interface Props {
  events: BrPortfolioEvent[];
  assets: BrAsset[];
  /** The title page shows one title, so it offers no filter. */
  filtered?: boolean;
  onReverse: (id: string, reason: string) => Promise<void>;
}

export function BrEventsTable({ events, assets, filtered = false, onReverse }: Props) {
  const t = useTranslations('brInvestments');
  const { formatDate } = useDateFormat();
  const { money } = useBrFigures();
  const [assetId, setAssetId] = useState('');
  const [type, setType] = useState('');
  const [reversing, setReversing] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const rows = events.filter(
    (event) => (!assetId || event.assetId === assetId) && (!type || event.eventType === type),
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversing || !reason.trim()) return;
    await onReverse(reversing, reason.trim());
    setReversing(null);
    setReason('');
  };

  return (
    <div className="space-y-4">
      {filtered && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:max-w-2xl">
          <Select
            id="br-log-asset"
            label={t('opening.asset')}
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            options={[
              { value: '', label: t('movement.all') },
              ...assets.map((asset) => ({ value: asset.id, label: asset.name })),
            ]}
          />
          <Select
            id="br-log-type"
            label={t('movement.type')}
            value={type}
            onChange={(e) => setType(e.target.value)}
            options={[
              { value: '', label: t('movement.all') },
              ...BR_MOVEMENT_TYPES.map((value) => ({ value, label: t(`movement.types.${value}`) })),
            ]}
          />
        </div>
      )}
      <section className={`${CARD_CLASS} overflow-x-auto`}>
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-gray-500 dark:text-gray-400">{t('movement.none')}</p>
        ) : (
          <table className={TABLE_CLASS}>
            <thead>
              <tr>
                <Th>{t('movement.type')}</Th>
                <Th>{t('movement.date')}</Th>
                <Th align="right">{t('movement.gross')}</Th>
                <Th align="right">{t('movement.tax')}</Th>
                <Th align="right">{t('movement.fees')}</Th>
                <Th>{t('list.actions')}</Th>
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {rows.map((event) => (
                <tr key={event.id} className={event.reversed ? 'opacity-60' : undefined}>
                  <Td>
                    <div className="font-medium">{t(`movement.types.${event.eventType}`)}</div>
                    <div className="text-gray-500 dark:text-gray-400">
                      {assets.find((asset) => asset.id === event.assetId)?.name}
                    </div>
                  </Td>
                  <Td>{formatDate(event.tradeDate)}</Td>
                  <Td align="right">{money(event.gross)}</Td>
                  <Td align="right">{money(event.incomeTax + event.iof)}</Td>
                  <Td align="right">{money(event.fees)}</Td>
                  <Td>
                    {event.reversed ? (
                      t('movement.reversed')
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setReversing(event.id)}>
                        {t('movement.reverse')}
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <Modal
        isOpen={reversing !== null}
        onClose={() => setReversing(null)}
        title={t('movement.reverse')}
        className="p-6"
      >
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('movement.reverseText')}</p>
          <Input
            id="br-reverse-reason"
            label={t('movement.reason')}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
          <FormActions
            onCancel={() => setReversing(null)}
            submitLabel={t('movement.reverse')}
            submitDisabled={!reason.trim()}
          />
        </form>
      </Modal>
    </div>
  );
}
