'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { BrMovementForm } from '@/components/br-investments/BrMovementForm';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { accountsApi } from '@/lib/accounts';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import { BrBalancesData, BrMovementData, BrPortfolioTitle, BrPosition } from '@/types/br-position';

const logger = createLogger('BrMovementDialog');

interface Props {
  onClose: () => void;
  /** Called after a write, so the page behind reads it. */
  onSaved: () => void;
}

interface Data {
  assets: BrAsset[];
  accounts: Account[];
  positions: BrPosition[];
  titles: BrPortfolioTitle[];
}

/** A movement of a Brazilian title, or its balance from the statement. */
export function BrMovementDialog({ onClose, onSaved }: Props) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  // `null` until every request answers: a failed load is not "nothing to choose".
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    Promise.all([
      brAssetsApi.getAll(),
      accountsApi.getAll(),
      brPositionsApi.getAll(),
      brPositionsApi.getPortfolio(),
    ])
      .then(([assets, accounts, positions, portfolio]) =>
        setData({ assets, accounts, positions, titles: portfolio.titles }),
      )
      .catch((error) => {
        setLoadFailed(true);
        logger.error(error);
      });
  }, []);

  const finish = async (write: () => Promise<unknown>, done: string, failed: string) => {
    try {
      await write();
      toast.success(done);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, failed));
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t('movement.heading')}
      maxWidth="5xl"
      className="p-6"
      pushHistory
    >
      {data ? (
        <BrMovementForm
          {...data}
          onConfirm={(movement: BrMovementData, key: string) =>
            finish(
              () => brPositionsApi.confirmMovement(movement, key),
              t('movement.saved'),
              t('movement.saveFailed'),
            )
          }
          onSaveBalances={(balances: BrBalancesData) =>
            finish(
              () => brPositionsApi.updateBalances(balances),
              t('balances.saved'),
              t('balances.saveFailed'),
            )
          }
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
