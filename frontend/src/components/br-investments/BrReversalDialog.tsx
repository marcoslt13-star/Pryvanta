'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { FormActions } from '@/components/ui/FormActions';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { brPositionsApi } from '@/lib/br-positions';
import type { BrTitleEntry } from '@/lib/br-title-entries';
import { newClientId } from '@/lib/client-id';
import { getErrorMessage } from '@/lib/errors';

interface Props {
  entry: BrTitleEntry;
  onClose: () => void;
  onReversed: () => void;
}

/** A movement is never edited: it is reversed, with the reason. */
export function BrReversalDialog({ entry, onClose, onReversed }: Props) {
  const t = useTranslations('brInvestments');
  const [reason, setReason] = useState('');
  const [isSaving, setSaving] = useState(false);
  const [idempotencyKey] = useState(newClientId);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await brPositionsApi.reverseMovement(entry.id, reason.trim(), idempotencyKey);
      toast.success(t('reversal.done'));
      onReversed();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, t('reversal.failed')));
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('reversal.title')} maxWidth="md" className="p-6" pushHistory>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t('reversal.text', { name: entry.name })}
        </p>
        <Input
          id="br-reversal-reason"
          label={t('reversal.reason')}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <FormActions
          onCancel={onClose}
          submitLabel={t('reversal.submit')}
          isSubmitting={isSaving}
          submitDisabled={!reason.trim()}
        />
      </form>
    </Modal>
  );
}
