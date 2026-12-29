'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { BrOpeningForm } from '@/components/br-investments/BrOpeningForm';
import { accountsApi } from '@/lib/accounts';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import { BrOpeningLoadData, BrPosition } from '@/types/br-position';

const logger = createLogger('BrOpeningDialog');

interface Props {
  onClose: () => void;
  /** Called after the entry is saved, so the page behind can read it. */
  onSaved: () => void;
  /** The load to correct; without it, a new one is entered. */
  loadId?: string;
}

/** An opening position, new or corrected, from outside the positions screen. */
export function BrOpeningDialog({ onClose, onSaved, loadId }: Props) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  // `null` until both requests answer: a failed load is not "nothing to choose".
  const [data, setData] = useState<{
    assets: BrAsset[];
    accounts: Account[];
    editing?: BrPosition[];
  } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    Promise.all([
      brAssetsApi.getAll(),
      accountsApi.getAll(),
      loadId ? brPositionsApi.getAll() : undefined,
    ])
      .then(([assets, accounts, positions]) => {
        const editing = positions?.filter((position) => position.loadId === loadId);
        // A load removed meanwhile must not open as a new one.
        if (editing?.length === 0) setLoadFailed(true);
        else setData({ assets, accounts, editing });
      })
      .catch((error) => {
        setLoadFailed(true);
        logger.error(error);
      });
  }, [loadId]);

  const confirm = async (load: BrOpeningLoadData, idempotencyKey: string) => {
    try {
      if (loadId) await brPositionsApi.updateLoad(loadId, load);
      else await brPositionsApi.confirm(load, idempotencyKey);
      toast.success(t(loadId ? 'opening.updated' : 'opening.saved'));
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, t('opening.saveFailed')));
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t(loadId ? 'opening.editTitle' : 'opening.title')}
      maxWidth="5xl"
      className="p-6"
      pushHistory
    >
      {data ? (
        <BrOpeningForm
          editing={data.editing}
          assets={data.assets}
          accounts={data.accounts}
          onConfirm={confirm}
          onCancel={onClose}
        />
      ) : loadFailed ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {t('positions.loadFailed')}
        </p>
      ) : (
        <LoadingSpinner text={tc('loading')} />
      )}
    </Modal>
  );
}
