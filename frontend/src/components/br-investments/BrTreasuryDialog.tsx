'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { brPositionsApi } from '@/lib/br-positions';
import { getErrorMessage } from '@/lib/errors';
import { sumMoney } from '@/lib/format';
import { createLogger } from '@/lib/logger';
import type { BrTreasuryPlan, BrTreasuryRow } from '@/types/br-position';

const logger = createLogger('BrTreasuryDialog');

/** How long to wait before asking again while the price file arrives. */
export const TREASURY_POLL_MS = 3_000;
/** Unanswered requests in a row before the wait is given up. */
const MAX_TIMEOUTS = 5;

interface Props {
  onClose: () => void;
  /** Called after the balances are saved, so the page behind reads them. */
  onSaved: () => void;
}

/** The Tesouro Direto balances at the published prices; nothing is saved before confirming. */
export function BrTreasuryDialog({ onClose, onSaved }: Props) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const { formatDate } = useDateFormat();
  const { formatCurrency, formatQuantity } = useNumberFormat();
  // `null` until the server has the prices: waiting is not "nothing to update".
  const [plan, setPlan] = useState<BrTreasuryPlan | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timeouts = 0;
    const ask = () => {
      brPositionsApi
        .previewTreasury()
        .then((next) => {
          if (closed) return;
          timeouts = 0;
          if (next.pending) timer = setTimeout(ask, TREASURY_POLL_MS);
          else setPlan(next);
        })
        .catch((error) => {
          if (closed) return;
          // No answer in time is not a refusal: the download goes on server-side.
          if ((error as { code?: string }).code === 'ECONNABORTED' && ++timeouts < MAX_TIMEOUTS) {
            timer = setTimeout(ask, TREASURY_POLL_MS);
            return;
          }
          setFailure(getErrorMessage(error, t('treasury.loadFailed')));
          logger.error(error);
        });
    };
    ask();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [t]);

  const save = async (priceDate: string) => {
    setSaving(true);
    try {
      await brPositionsApi.applyTreasury(priceDate);
      toast.success(t('treasury.saved'));
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, t('treasury.saveFailed')));
      setSaving(false);
    }
  };

  const money = (value: number | null | undefined, currency: string) =>
    value === null || value === undefined ? t('positions.unknown') : formatCurrency(value, currency);
  // Taxes and custody together, unknown as soon as one of them is.
  const charges = ({ figures }: BrTreasuryRow) => {
    if (!figures) return null;
    const { incomeTax, iof, custodyFee } = figures;
    return incomeTax === null || iof === null || custodyFee === null
      ? null
      : sumMoney([incomeTax, iof, custodyFee]);
  };
  const canSave = plan?.rows.some((row) => row.figures) ?? false;

  return (
    <Modal isOpen onClose={onClose} title={t('treasury.title')} maxWidth="5xl" className="p-6" pushHistory>
      {failure ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {failure}
        </p>
      ) : !plan ? (
        <LoadingSpinner text={t('treasury.loading')} />
      ) : plan.priceDate === null ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('treasury.empty')}</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('treasury.text', { date: formatDate(plan.priceDate) })}
          </p>
          <div className="overflow-x-auto">
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <Th>{t('treasury.purchase')}</Th>
                  <Th align="right">{t('treasury.previous')}</Th>
                  <Th align="right">{t('positions.gross')}</Th>
                  <Th align="right">{t('treasury.charges')}</Th>
                  <Th align="right">{t('treasury.net')}</Th>
                </tr>
              </thead>
              <tbody className={TABLE_BODY_CLASS}>
                {plan.rows.map((row) => (
                  <tr key={row.applicationId}>
                    <Td>
                      {row.assetName}
                      <span className="block text-xs text-gray-500 dark:text-gray-400">
                        {[
                          row.applicationDate ? formatDate(row.applicationDate) : t('positions.aggregate'),
                          row.quantity === null ? null : formatQuantity(row.quantity),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {row.skipped && (
                        <span className="block text-xs text-amber-700 dark:text-amber-400">
                          {t(`treasury.skipped.${row.skipped}`)}
                        </span>
                      )}
                    </Td>
                    <Td align="right">{money(row.previousGross, row.currencyCode)}</Td>
                    <Td align="right">{row.figures ? money(row.figures.gross, row.currencyCode) : '-'}</Td>
                    <Td align="right">{row.figures ? money(charges(row), row.currencyCode) : '-'}</Td>
                    <Td align="right">{row.figures ? money(row.figures.net, row.currencyCode) : '-'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="outline" onClick={onClose}>
          {tc('cancel')}
        </Button>
        {canSave && plan?.priceDate && (
          <Button onClick={() => save(plan.priceDate!)} isLoading={isSaving}>
            {t('treasury.save')}
          </Button>
        )}
      </div>
    </Modal>
  );
}
