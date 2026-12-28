'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/layout/PageHeader';
import { CARD_CLASS } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { usePreferencesStore } from '@/store/preferencesStore';

/** The Brazil market switch, as every screen of the module shows it. */
export function BrMarketGate({ children }: { children: ReactNode }) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');
  const isLoaded = usePreferencesStore((state) => state.isLoaded);
  const isEnabled = usePreferencesStore(
    (state) => state.preferences?.brazilMarketEnabled === true,
  );

  if (isEnabled) return children;
  return (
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
  );
}
