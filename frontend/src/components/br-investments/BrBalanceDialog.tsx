'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { BrBalancesForm } from '@/components/br-investments/BrBalancesForm';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { BrAsset } from '@/types/br-asset';
import type { BrBalancesData, BrFundBalance, BrPortfolioTitle, BrPosition } from '@/types/br-position';

const logger = createLogger('BrBalanceDialog');

interface Props {
  balance: BrFundBalance;
  onClose: () => void;
  onSaved: () => void;
}

interface Data {
  assets: BrAsset[];
  positions: BrPosition[];
  titles: BrPortfolioTitle[];
}

/** Corrects a balance entered for a fund, on its own date. */
export function BrBalanceDialog({ balance, onClose, onSaved }: Props) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const mine = (row: { assetId: string; accountId: string }) =>
      row.assetId === balance.assetId && row.accountId === balance.accountId;
    Promise.all([brAssetsApi.getAll(), brPositionsApi.getAll(), brPositionsApi.getPortfolio()])
      .then(([assets, positions, portfolio]) =>
        setData({ assets, positions: positions.filter(mine), titles: portfolio.titles.filter(mine) }),
      )
      .catch((error) => {
        setLoadFailed(true);
        logger.error(error);
      });
  }, [balance.assetId, balance.accountId]);

  const save = async (balances: BrBalancesData) => {
    try {
      await brPositionsApi.updateBalances(balances);
      toast.success(t('balances.saved'));
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, t('balances.saveFailed')));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('movement.types.BALANCE')} maxWidth="5xl" className="p-6" pushHistory>
      {data ? (
        <BrBalancesForm {...data} editing={balance} onSave={save} onCancel={onClose} />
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
