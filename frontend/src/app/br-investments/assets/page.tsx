'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { ListBottomPager } from '@/components/ui/ListBottomPager';
import { SummaryCard, SummaryIcons } from '@/components/ui/SummaryCard';
import {
  SEGMENTED_TOOLBAR_GROUP_CLASS,
  toolbarSegmentClass,
} from '@/components/ui/segmented-control';
import { UnsavedChangesDialog } from '@/components/ui/UnsavedChangesDialog';
import { BrAssetForm } from '@/components/br-investments/BrAssetForm';
import {
  BrAssetList,
  type BrAssetRow,
  type BrAssetSortField,
} from '@/components/br-investments/BrAssetList';
import { BrKindChooser } from '@/components/br-investments/BrKindChooser';
import { BrMarketGate } from '@/components/br-investments/BrMarketGate';
import { BrFormKind, brFormKind } from '@/lib/br-asset-fields';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useFormModal } from '@/hooks/useFormModal';
import { useSortableTable } from '@/hooks/useSortableTable';
import { brAssetsApi } from '@/lib/br-assets';
import { brIssuerOf, matchesBrAsset } from '@/lib/br-asset-form';
import { brPositionsApi } from '@/lib/br-positions';
import { brTitleSummaries } from '@/lib/br-title-summary';
import { PAGE_SIZE } from '@/lib/constants';
import { compareKnown } from '@/lib/helpers/compare-known';
import { exchangeRatesApi } from '@/lib/exchange-rates';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { useMobileAddAction } from '@/store/mobileAddActionStore';
import { BrAsset, BrAssetData } from '@/types/br-asset';
import type { BrPortfolioTitle } from '@/types/br-position';

const logger = createLogger('BrAssets');

const STATUSES = ['all', 'active', 'inactive'] as const;
type StatusFilter = (typeof STATUSES)[number];

const SORT_VALUE: Record<BrAssetSortField, (row: BrAssetRow) => string | number | null> = {
  symbol: (row) => row.asset.code || null,
  name: (row) => row.asset.name,
  type: (row) => row.asset.product,
  quantity: (row) => row.quantity,
  value: (row) => row.value,
  issuer: (row) => row.issuer || null,
  currency: (row) => row.asset.currencyCode,
  rate: (row) => row.asset.contractedRate ?? null,
  maturity: (row) => row.asset.maturityDate ?? null,
};

export default function BrAssetsPage() {
  return (
    <ProtectedRoute>
      <BrAssetsContent />
    </ProtectedRoute>
  );
}

function BrAssetsContent() {
  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8">
        <BrMarketGate>
          <BrAssetsRegister />
        </BrMarketGate>
      </main>
    </PageLayout>
  );
}

function BrAssetsRegister() {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  // `null` until the request answers: a failed load is not an empty register.
  const [assets, setAssets] = useState<BrAsset[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [currencyCodes, setCurrencyCodes] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  // `null` until the request answers; `failed` leaves the figures unknown.
  const [titles, setTitles] = useState<BrPortfolioTitle[] | null>(null);
  const [titlesFailed, setTitlesFailed] = useState(false);
  const [status, setStatus] = useState<StatusFilter>('active');
  const [page, setPage] = useState(1);
  const today = useFinancialToday();
  const { sortField, sortDirection, handleSort } = useSortableTable<BrAssetSortField>(
    'brInvestments.assets.sort',
    { field: 'name', direction: 'asc' },
  );
  const [toDelete, setToDelete] = useState<BrAsset | null>(null);
  // Which form a new title uses; `null` while it is still being chosen.
  const [newKind, setNewKind] = useState<BrFormKind | null>(null);
  const {
    showForm,
    editingItem,
    openCreate,
    openEdit,
    close,
    modalProps,
    setFormDirty,
    unsavedChangesDialog,
    formSubmitRef,
  } = useFormModal<BrAsset>();

  useEffect(() => {
    brAssetsApi
      .getAll()
      .then(setAssets)
      .catch((error) => {
        setLoadFailed(true);
        toast.error(getErrorMessage(error, t('page.toasts.loadFailed')));
        logger.error(error);
      });
    brPositionsApi
      .getPortfolio()
      .then((portfolio) => setTitles(portfolio.titles))
      .catch((error) => {
        setTitlesFailed(true);
        logger.error(error);
      });
    exchangeRatesApi
      .getCurrencies()
      .then((list) => setCurrencyCodes(list.map((currency) => currency.code)))
      // BRL and the asset's own currency are always offered.
      .catch((error) => logger.error(error));
  }, [t]);

  const startCreate = useCallback(() => {
    setNewKind(null);
    openCreate();
  }, [openCreate]);

  useMobileAddAction(t('page.newAsset'), startCreate);

  const save = async (data: BrAssetData) => {
    try {
      const saved = editingItem
        ? await brAssetsApi.update(editingItem.id, data)
        : await brAssetsApi.create(data);
      toast.success(t(editingItem ? 'page.toasts.updated' : 'page.toasts.created'));
      close();
      setAssets((previous) =>
        [...(previous ?? []).filter((asset) => asset.id !== saved.id), saved].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
    } catch (error) {
      toast.error(getErrorMessage(error, t('page.toasts.saveFailed')));
      throw error;
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const { id } = toDelete;
    setToDelete(null);
    try {
      await brAssetsApi.delete(id);
      toast.success(t('page.toasts.deleted'));
      setAssets((previous) => (previous ?? []).filter((asset) => asset.id !== id));
    } catch (error) {
      toast.error(getErrorMessage(error, t('page.toasts.deleteFailed')));
    }
  };

  const rows: BrAssetRow[] = brTitleSummaries(assets ?? [], titles, today).map((summary) => ({
    ...summary,
    issuer:
      summary.asset.product === 'TESOURO_DIRETO'
        ? t('summary.treasury')
        : brIssuerOf(summary.asset),
  }));
  const activeCount = rows.filter((row) => row.isActive).length;
  const counts: Record<StatusFilter, number> = {
    all: rows.length,
    active: activeCount,
    inactive: rows.length - activeCount,
  };
  const distinct = (values: string[]) => new Set(values.filter(Boolean)).size;
  const sign = sortDirection === 'asc' ? 1 : -1;
  const sortValue = SORT_VALUE[sortField] ?? SORT_VALUE.name;
  const visible = rows
    .filter((row) => status === 'all' || row.isActive === (status === 'active'))
    .filter((row) =>
      matchesBrAsset(row.asset, search, [t(`product.${row.asset.product}`), row.issuer]),
    )
    // An unknown value sorts last in either direction.
    .sort((a, b) => {
      const av = sortValue(a);
      const bv = sortValue(b);
      if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
      return sign * compareKnown(av, bv) || a.asset.name.localeCompare(b.asset.name);
    });
  const totalPages = Math.ceil(visible.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const loading = assets === null || (titles === null && !titlesFailed);
  const formKind = editingItem ? brFormKind(editingItem.product) : newKind;
  const modalTitle = !formKind
    ? t('page.modalTitleNew')
    : t(editingItem ? 'page.modalTitleEditKind' : 'page.modalTitleNewKind', {
        kind: t(`kind.${formKind}.title`),
      });

  return (
    <>
      <PageHeader
        title={t('page.title')}
        subtitle={t('page.subtitle')}
        help="brInvestmentAssets"
        actions={
          <Button onClick={startCreate} disabled={assets === null}>
            {t('page.newAsset')}
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-6">
        <SummaryCard
          label={t('cards.total')}
          value={assets === null ? '-' : rows.length}
          icon={SummaryIcons.barChart}
        />
        <SummaryCard
          label={t('cards.types')}
          value={assets === null ? '-' : distinct(rows.map((row) => row.asset.product))}
          icon={SummaryIcons.tag}
        />
        <SummaryCard
          label={t('cards.issuers')}
          value={assets === null ? '-' : distinct(rows.map((row) => row.issuer))}
          icon={SummaryIcons.list}
        />
        <SummaryCard
          label={t('cards.currencies')}
          value={assets === null ? '-' : distinct(rows.map((row) => row.asset.currencyCode))}
          icon={SummaryIcons.money}
        />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="w-full sm:flex-1 sm:max-w-md">
          <Input
            id="br-search"
            placeholder={t('page.searchPlaceholder')}
            aria-label={t('page.searchPlaceholder')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div role="group" aria-label={t('status.label')} className={SEGMENTED_TOOLBAR_GROUP_CLASS}>
          {STATUSES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setStatus(option);
                setPage(1);
              }}
              aria-pressed={status === option}
              className={toolbarSegmentClass(status === option)}
            >
              {t(`status.${option}`, { count: counts[option] })}
            </button>
          ))}
        </div>
      </div>

      {titlesFailed && (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          {t('page.toasts.valuesFailed')}
        </p>
      )}

      <div className={`${CARD_CLASS} overflow-hidden`}>
        {loading ? (
          loadFailed ? (
            <p role="alert" className="p-6 text-sm text-red-600 dark:text-red-400">
              {t('page.toasts.loadFailed')}
            </p>
          ) : (
            <LoadingSpinner text={tc('loading')} />
          )
        ) : (
          <BrAssetList
            rows={visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)}
            isFiltered={search.trim() !== '' || (rows.length > 0 && status !== 'all')}
            sortField={sortField}
            sortDirection={sortDirection}
            onSort={(field) => {
              handleSort(field);
              setPage(1);
            }}
            onEdit={openEdit}
            onDelete={setToDelete}
          />
        )}
      </div>

      {!loading && (
        <ListBottomPager
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={visible.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemName={t('list.itemName')}
          totalLabel={t('page.count', { count: visible.length })}
        />
      )}

      <Modal
        isOpen={showForm}
        onClose={close}
        {...modalProps}
        title={modalTitle}
        maxWidth={formKind ? '5xl' : '2xl'}
        className="p-6"
      >
        {formKind ? (
          <BrAssetForm
            key={formKind}
            kind={formKind}
            asset={editingItem}
            assets={assets ?? []}
            currencyCodes={currencyCodes}
            onSubmit={save}
            onCancel={close}
            onBack={editingItem ? undefined : () => setNewKind(null)}
            onDirtyChange={setFormDirty}
            submitRef={formSubmitRef}
          />
        ) : (
          <BrKindChooser onChoose={setNewKind} onCancel={close} />
        )}
      </Modal>
      <UnsavedChangesDialog {...unsavedChangesDialog} />

      <ConfirmDialog
        isOpen={toDelete !== null}
        title={t('page.deleteTitle')}
        message={toDelete ? t('page.deleteMessage', { name: toDelete.name }) : ''}
        confirmLabel={tc('delete')}
        cancelLabel={tc('cancel')}
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
