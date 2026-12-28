'use client';

import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import type { Transaction } from '@/types/transaction';

interface InstallmentDeleteDialogProps {
  /** The installment row the delete was opened on; null while closed. */
  transaction: Pick<Transaction, 'installmentNumber' | 'installmentCount'> | null;
  onChooseOne: () => void;
  onChooseAll: () => void;
  onCancel: () => void;
}

/**
 * Asked when an installment row's delete is opened
 * (docs/specs/credit-card-installments.md section 10): this installment only,
 * or every unreconciled installment of the purchase.
 */
export function InstallmentDeleteDialog({
  transaction,
  onChooseOne,
  onChooseAll,
  onCancel,
}: InstallmentDeleteDialogProps) {
  const t = useTranslations('transactions');
  if (!transaction) return null;
  return (
    <Modal
      isOpen
      onClose={onCancel}
      maxWidth="md"
      padding="md"
      title={t('list.installments.deleteTitle')}
      footer={
        <Button variant="outline" onClick={onCancel}>
          {t('list.installments.cancel')}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {t('list.installments.deleteMessage', {
            number: transaction.installmentNumber ?? 0,
            count: transaction.installmentCount ?? 0,
          })}
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="danger" onClick={onChooseAll}>
            {t('list.installments.wholePurchase')}
          </Button>
          <Button variant="outline" onClick={onChooseOne}>
            {t('list.installments.onlyThis')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
