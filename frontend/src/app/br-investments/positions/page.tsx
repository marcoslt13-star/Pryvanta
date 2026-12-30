'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { BrBalancesForm } from '@/components/br-investments/BrBalancesForm';
import { BrMarketGate } from '@/components/br-investments/BrMarketGate';
import { BrOpeningForm } from '@/components/br-investments/BrOpeningForm';
import { BrPositionList } from '@/components/br-investments/BrPositionList';
import { accountsApi } from '@/lib/accounts';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { useMobileAddAction } from '@/store/mobileAddActionStore';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import {
  BrBalancesData,
  BrOpeningLoadData,
  BrPortfolioTitle,
  BrPosition,
} from '@/types/br-position';

const logger = createLogger('BrPositions');

export default function BrPositionsPage() {
  return (
    <ProtectedRoute>
      <PageLayout>
        <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8">
          <BrMarketGate>
            <BrPositions />
          </BrMarketGate>
        </main>
      </PageLayout>
    </ProtectedRoute>
  );
}

interface Data {
  positions: BrPosition[];
  assets: BrAsset[];
  accounts: Account[];
  titles: BrPortfolioTitle[];
}

function BrPositions() {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  // `null` until every request answers: a failed load is not an empty list.
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dialog, setDialog] = useState<'opening' | 'balances' | null>(null);
  const [editingLoad, setEditingLoad] = useState<string | null>(null);
  const [toUndo, setToUndo] = useState<{ loadId: string; name: string } | null>(null);

  useEffect(() => {
    Promise.all([
      brPositionsApi.getAll(),
      brAssetsApi.getAll(),
      accountsApi.getAll(),
      brPositionsApi.getPortfolio(),
    ])
      .then(([positions, assets, accounts, portfolio]) =>
        setData({ positions, assets, accounts, titles: portfolio.titles }),
      )
      .catch((error) => {
        setLoadFailed(true);
        toast.error(getErrorMessage(error, t('positions.loadFailed')));
        logger.error(error);
      });
  }, [t]);

  const openOpening = useCallback(() => {
    setEditingLoad(null);
    setDialog('opening');
  }, []);
  useMobileAddAction(t('opening.title'), openOpening);

  const setPositions = (positions: BrPosition[]) =>
    setData((previous) => previous && { ...previous, positions });

  const confirmOpening = async (load: BrOpeningLoadData, idempotencyKey: string) => {
    try {
      setPositions(
        editingLoad
          ? await brPositionsApi.updateLoad(editingLoad, load)
          : await brPositionsApi.confirm(load, idempotencyKey),
      );
      toast.success(t(editingLoad ? 'opening.updated' : 'opening.saved'));
      setDialog(null);
    } catch (error) {
      toast.error(getErrorMessage(error, t('opening.saveFailed')));
    }
  };

  const saveBalances = async (balances: BrBalancesData) => {
    try {
      setPositions(await brPositionsApi.updateBalances(balances));
      toast.success(t('balances.saved'));
      setDialog(null);
    } catch (error) {
      toast.error(getErrorMessage(error, t('balances.saveFailed')));
    }
  };

  const undo = async () => {
    if (!toUndo) return;
    const { loadId } = toUndo;
    setToUndo(null);
    try {
      await brPositionsApi.removeLoad(loadId);
      toast.success(t('positions.undone'));
      setData(
        (previous) =>
          previous && {
            ...previous,
            positions: previous.positions.filter((position) => position.loadId !== loadId),
          },
      );
    } catch (error) {
      toast.error(getErrorMessage(error, t('positions.undoFailed')));
    }
  };

  return (
    <>
      <PageHeader
        title={t('page.title')}
        subtitle={t('positions.subtitle')}
        help="brInvestmentAssets"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/br-investments/assets"
              className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
            >
              {t('positions.assetsLink')}
            </Link>
            <Button
              variant="outline"
              onClick={() => setDialog('balances')}
              disabled={!data?.positions.length}
            >
              {t('balances.title')}
            </Button>
            <Button onClick={openOpening} disabled={data === null}>
              {t('opening.title')}
            </Button>
          </div>
        }
      />

      {data === null ? (
        <div className={CARD_CLASS}>
          {loadFailed ? (
            <p role="alert" className="p-6 text-sm text-red-600 dark:text-red-400">
              {t('positions.loadFailed')}
            </p>
          ) : (
            <LoadingSpinner text={tc('loading')} />
          )}
        </div>
      ) : data.positions.length === 0 ? (
        <div className={CARD_CLASS}>
          <EmptyState title={t('positions.empty')} description={t('positions.emptyText')} />
        </div>
      ) : (
        <BrPositionList
          {...data}
          onUndo={(loadId, name) => setToUndo({ loadId, name })}
          onEdit={(loadId) => {
            setEditingLoad(loadId);
            setDialog('opening');
          }}
        />
      )}

      <Modal
        isOpen={dialog !== null}
        onClose={() => setDialog(null)}
        title={t(
          dialog === 'balances'
            ? 'balances.title'
            : editingLoad
              ? 'opening.editTitle'
              : 'opening.title',
        )}
        maxWidth="5xl"
        className="p-6"
        pushHistory
      >
        {data && dialog === 'opening' && (
          <BrOpeningForm
            key={editingLoad ?? 'new'}
            editing={
              editingLoad
                ? data.positions.filter((position) => position.loadId === editingLoad)
                : undefined
            }
            assets={data.assets}
            accounts={data.accounts}
            onConfirm={confirmOpening}
            onCancel={() => setDialog(null)}
          />
        )}
        {data && dialog === 'balances' && (
          <BrBalancesForm {...data} onSave={saveBalances} onCancel={() => setDialog(null)} />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={toUndo !== null}
        title={t('positions.undoTitle')}
        message={toUndo ? t('positions.undoMessage', { name: toUndo.name }) : ''}
        confirmLabel={t('positions.undo')}
        cancelLabel={tc('cancel')}
        variant="danger"
        onConfirm={undo}
        onCancel={() => setToUndo(null)}
      />
    </>
  );
}
