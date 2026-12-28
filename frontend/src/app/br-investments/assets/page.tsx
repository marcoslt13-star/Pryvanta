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
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { UnsavedChangesDialog } from '@/components/ui/UnsavedChangesDialog';
import { BrAssetForm } from '@/components/br-investments/BrAssetForm';
import { BrAssetList } from '@/components/br-investments/BrAssetList';
import { BrKindChooser } from '@/components/br-investments/BrKindChooser';
import { BrFormKind, brFormKind } from '@/lib/br-asset-fields';
import { useFormModal } from '@/hooks/useFormModal';
import { brAssetsApi } from '@/lib/br-assets';
import { matchesBrAsset } from '@/lib/br-asset-form';
import { exchangeRatesApi } from '@/lib/exchange-rates';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { useMobileAddAction } from '@/store/mobileAddActionStore';
import { usePreferencesStore } from '@/store/preferencesStore';
import { BrAsset, BrAssetData } from '@/types/br-asset';

const logger = createLogger('BrAssets');

export default function BrAssetsPage() {
  return (
    <ProtectedRoute>
      <BrAssetsContent />
    </ProtectedRoute>
  );
}

function BrAssetsContent() {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const isLoaded = usePreferencesStore((state) => state.isLoaded);
  const isEnabled = usePreferencesStore(
    (state) => state.preferences?.brazilMarketEnabled === true,
  );

  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8">
        {isEnabled ? (
          <BrAssetsRegister />
        ) : (
          <>
            <PageHeader title={t('page.title')} help="brInvestmentAssets" />
            <div className={CARD_CLASS}>
              {isLoaded ? (
                <EmptyState
                  title={t('page.disabledTitle')}
                  description={t('page.disabledText')}
                  action={
                    <Link href="/settings" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
                      {t('page.openSettings')}
                    </Link>
                  }
                />
              ) : (
                <LoadingSpinner text={tc('loading')} />
              )}
            </div>
          </>
        )}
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

  const visible = (assets ?? []).filter((asset) =>
    matchesBrAsset(asset, search, [t(`product.${asset.product}`)]),
  );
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

      <div className="mb-4 sm:max-w-md">
        <Input
          id="br-search"
          placeholder={t('page.searchPlaceholder')}
          aria-label={t('page.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className={`${CARD_CLASS} overflow-hidden`}>
        {assets === null ? (
          loadFailed ? (
            <p role="alert" className="p-6 text-sm text-red-600 dark:text-red-400">
              {t('page.toasts.loadFailed')}
            </p>
          ) : (
            <LoadingSpinner text={tc('loading')} />
          )
        ) : (
          <BrAssetList
            assets={visible}
            isFiltered={search.trim() !== ''}
            onEdit={openEdit}
            onDelete={setToDelete}
          />
        )}
      </div>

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
