'use client';

import { useTranslations } from 'next-intl';
import {
  BanknotesIcon,
  BuildingLibraryIcon,
  ChartPieIcon,
  SunIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/Button';
import { BR_FORM_KINDS, BrFormKind } from '@/lib/br-asset-fields';

const ICONS: Record<BrFormKind, typeof SunIcon> = {
  treasury: BuildingLibraryIcon,
  bank: BanknotesIcon,
  cra: SunIcon,
  fund: ChartPieIcon,
};

interface BrKindChooserProps {
  onChoose: (kind: BrFormKind) => void;
  onCancel: () => void;
}

/** The first step of a new title: which of the four forms. */
export function BrKindChooser({ onChoose, onCancel }: BrKindChooserProps) {
  const t = useTranslations('brInvestments');
  const tc = useTranslations('common');

  return (
    <>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{t('page.chooseKind')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {BR_FORM_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onChoose(kind)}
              className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 p-4 text-left transition-colors motion-reduce:transition-none hover:border-blue-500 dark:hover:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Icon aria-hidden className="h-6 w-6 flex-shrink-0 text-blue-600 dark:text-blue-400" />
              <span>
                <span className="block font-medium text-gray-900 dark:text-gray-100">
                  {t(`kind.${kind}.title`)}
                </span>
                <span className="block text-sm text-gray-500 dark:text-gray-400">
                  {t(`kind.${kind}.text`)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end pt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {tc('cancel')}
        </Button>
      </div>
    </>
  );
}
