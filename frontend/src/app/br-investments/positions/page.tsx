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
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Tabs, tabId, tabPanelId } from '@/components/ui/Tabs';
import { BrBalancesForm } from '@/components/br-investments/BrBalancesForm';
import { BrMarketGate } from '@/components/br-investments/BrMarketGate';
import { BrOpeningForm } from '@/components/br-investments/BrOpeningForm';
import { BrEventsTable } from '@/components/br-investments/BrEventsTable';
import { BrPositionsTab } from '@/components/br-investments/BrPositionsTab';
import { BrTitleView } from '@/components/br-investments/BrTitleView';
import { BrTransactionForm } from '@/components/br-investments/BrTransactionForm';
import { accountsApi } from '@/lib/accounts';
import { brAssetsApi } from '@/lib/br-assets';
import { brPositionsApi } from '@/lib/br-positions';
import { newClientId } from '@/lib/client-id';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { useMobileAddAction } from '@/store/mobileAddActionStore';
import { Account } from '@/types/account';
import { BrAsset } from '@/types/br-asset';
import {
  BrBalancesData,
  BrEventData,
  BrOpeningLoadData,
  BrPortfolio,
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
  portfolio: BrPortfolio;
  assets: BrAsset[];
  accounts: Account[];
}

type TabKey = 'positions' | 'log' | 'balances';
type View =
  | { kind: 'tabs' }
  | { kind: 'title'; assetId: string; accountId: string }
  | { kind: 'opening'; assetId?: string }
  | { kind: 'move'; assetId?: string };

/** The one screen of the module: tabs, and the pages reached from them. */
function BrPositions() {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  // `null` until every request answers: a failed load is not an empty list.
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tab, setTab] = useState<TabKey>('positions');
  const [view, setView] = useState<View>({ kind: 'tabs' });
  const [toUndo, setToUndo] = useState<{ loadId: string; name: string } | null>(null);

  useEffect(() => {
    Promise.all([brPositionsApi.getPortfolio(), brAssetsApi.getAll(), accountsApi.getAll()])
      .then(([portfolio, assets, accounts]) => setData({ portfolio, assets, accounts }))
      .catch((error) => {
        setLoadFailed(true);
        toast.error(getErrorMessage(error, t('positions.loadFailed')));
        logger.error(error);
      });
  }, [t]);

  const openMove = useCallback(() => setView({ kind: 'move' }), []);
  useMobileAddAction(t('movement.new'), openMove);

  const setPortfolio = (portfolio: BrPortfolio) =>
    setData((previous) => previous && { ...previous, portfolio });
  const reload = async () => {
    try {
      setPortfolio(await brPositionsApi.getPortfolio());
    } catch (error) {
      setData(null);
      setLoadFailed(true);
      logger.error(error);
    }
  };
  const home = () => setView({ kind: 'tabs' });

  const confirmOpening = async (load: BrOpeningLoadData, idempotencyKey: string) => {
    try {
      await brPositionsApi.confirm(load, idempotencyKey);
      toast.success(t('opening.saved'));
      await reload();
      home();
    } catch (error) {
      toast.error(getErrorMessage(error, t('opening.saveFailed')));
    }
  };

  const confirmMove = async (event: BrEventData, idempotencyKey: string) => {
    setPortfolio(await brPositionsApi.confirmEvent(event, idempotencyKey));
    toast.success(t('movement.saved'));
    setView({ kind: 'title', assetId: event.assetId, accountId: event.accountId });
  };

  const reverse = async (id: string, reason: string) => {
    try {
      setPortfolio(await brPositionsApi.reverseEvent(id, reason, newClientId()));
      toast.success(t('movement.reversedDone'));
    } catch (error) {
      toast.error(getErrorMessage(error, t('movement.reverseFailed')));
    }
  };

  const saveBalances = async (balances: BrBalancesData) => {
    try {
      await brPositionsApi.updateBalances(balances);
      toast.success(t('balances.saved'));
      await reload();
      setTab('positions');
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
      await reload();
      home();
    } catch (error) {
      toast.error(getErrorMessage(error, t('positions.undoFailed')));
    }
  };

  const openLots = data?.portfolio.titles.flatMap((title) =>
    title.lots
      .filter((lot) => !lot.closed)
      .map((lot) => ({
        id: lot.id,
        assetId: title.assetId,
        applicationDate: lot.applicationDate,
      })),
  );
  const shownTitle =
    view.kind === 'title'
      ? data?.portfolio.titles.find(
          (title) => title.assetId === view.assetId && title.accountId === view.accountId,
        )
      : undefined;
  const shownAsset = data?.assets.find((asset) => asset.id === shownTitle?.assetId);
  const tabs = [
    { key: 'positions' as const, label: t('tabs.positions') },
    { key: 'log' as const, label: t('tabs.log') },
    { key: 'balances' as const, label: t('balances.title') },
  ];
  const inTitle = view.kind === 'title' ? view.assetId : undefined;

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
              onClick={() => setView({ kind: 'opening', assetId: inTitle })}
              disabled={data === null}
            >
              {t('opening.already')}
            </Button>
            <Button
              onClick={() => setView({ kind: 'move', assetId: inTitle })}
              disabled={data === null}
            >
              + {t('movement.new')}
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
      ) : view.kind === 'opening' ? (
        <section className={`${CARD_CLASS} p-4`}>
          <BrOpeningForm
            assets={data.assets}
            accounts={data.accounts}
            initialAssetId={view.assetId}
            onConfirm={confirmOpening}
            onCancel={home}
          />
        </section>
      ) : view.kind === 'move' ? (
        <BrTransactionForm
          assets={data.assets}
          accounts={data.accounts}
          portfolio={data.portfolio}
          initialAssetId={view.assetId}
          onConfirm={confirmMove}
          onCancel={home}
        />
      ) : shownTitle && shownAsset ? (
        <BrTitleView
          title={shownTitle}
          asset={shownAsset}
          events={data.portfolio.events.filter(
            (event) =>
              event.assetId === shownTitle.assetId && event.accountId === shownTitle.accountId,
          )}
          onBack={home}
          onUndo={(loadId, name) => setToUndo({ loadId, name })}
          onReverse={reverse}
        />
      ) : (
        <div className="space-y-4">
          <Tabs
            tabs={tabs}
            value={tab}
            onChange={setTab}
            idPrefix="br"
            ariaLabel={t('page.title')}
          />
          <div role="tabpanel" id={tabPanelId('br', tab)} aria-labelledby={tabId('br', tab)}>
            {tab === 'positions' && (
              <BrPositionsTab
                portfolio={data.portfolio}
                assets={data.assets}
                onOpen={({ assetId, accountId }) =>
                  setView({ kind: 'title', assetId, accountId })
                }
              />
            )}
            {tab === 'log' && (
              <BrEventsTable
                events={data.portfolio.events}
                assets={data.assets}
                filtered
                onReverse={reverse}
              />
            )}
            {tab === 'balances' && (
              <section className={`${CARD_CLASS} p-4`}>
                <BrBalancesForm
                  positions={openLots ?? []}
                  assets={data.assets}
                  onSave={saveBalances}
                  onCancel={() => setTab('positions')}
                />
              </section>
            )}
          </div>
        </div>
      )}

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
