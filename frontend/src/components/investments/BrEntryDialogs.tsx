'use client';

import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { BrBalanceDialog } from '@/components/br-investments/BrBalanceDialog';
import { BrOpeningDialog } from '@/components/br-investments/BrOpeningDialog';
import { BrReversalDialog } from '@/components/br-investments/BrReversalDialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { brEntryDeletion } from '@/lib/br-load';
import { brPositionsApi } from '@/lib/br-positions';
import type { BrTitleEntry } from '@/lib/br-title-entries';
import { getErrorMessage } from '@/lib/errors';

export interface BrEntryRequest {
  kind: 'edit' | 'delete' | 'reverse';
  entry: BrTitleEntry;
}

interface Props {
  request: BrEntryRequest | null;
  onClose: () => void;
  /** Called after a write, so the page reads it. */
  onChanged: () => void;
}

/**
 * Edit and delete of an opening line or a fund balance, and the reversal of a
 * movement, from the register they are listed in.
 */
export function BrEntryDialogs({ request, onClose, onChanged }: Props) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');

  const remove = async (entry: BrTitleEntry) => {
    onClose();
    try {
      if (entry.balance) {
        await brPositionsApi.removeBalance(entry.balance);
        toast.success(t('entries.deleted'));
        onChanged();
        return;
      }
      // Read now: the load is rewritten from what the server holds.
      const deletion = brEntryDeletion(await brPositionsApi.getAll(), entry);
      if (deletion?.kind === 'remove') await brPositionsApi.removeLoad(deletion.loadId);
      if (deletion?.kind === 'update') {
        await brPositionsApi.updateLoad(deletion.loadId, deletion.data);
      }
      toast.success(t('entries.deleted'));
      onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error, t('entries.deleteFailed')));
    }
  };

  return (
    <>
      {request?.kind === 'reverse' && (
        <BrReversalDialog entry={request.entry} onClose={onClose} onReversed={onChanged} />
      )}
      {request?.kind === 'edit' && request.entry.loadId && (
        <BrOpeningDialog loadId={request.entry.loadId} onClose={onClose} onSaved={onChanged} />
      )}
      {request?.kind === 'edit' && request.entry.balance && (
        <BrBalanceDialog balance={request.entry.balance} onClose={onClose} onSaved={onChanged} />
      )}
      <ConfirmDialog
        isOpen={request?.kind === 'delete'}
        title={request?.entry.balance ? t('entries.deleteBalanceTitle') : t('entries.deleteTitle')}
        message={
          request
            ? t(request.entry.balance ? 'entries.deleteBalanceMessage' : 'entries.deleteMessage', {
                name: request.entry.name,
              })
            : ''
        }
        confirmLabel={tc('delete')}
        cancelLabel={tc('cancel')}
        variant="danger"
        onConfirm={() => request && remove(request.entry)}
        onCancel={onClose}
      />
    </>
  );
}
