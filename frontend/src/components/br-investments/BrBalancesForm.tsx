'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { FormActions } from '@/components/ui/FormActions';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { entryDecimalPlaces } from '@/lib/format';
import { BrAsset } from '@/types/br-asset';
import { BrBalancesData, BrPosition } from '@/types/br-position';

interface Props {
  positions: Pick<BrPosition, 'id' | 'assetId' | 'applicationDate'>[];
  assets: BrAsset[];
  onSave: (data: BrBalancesData) => Promise<void>;
  onCancel: () => void;
}

type Typed = { grossBalance?: number; netBalance?: number };

/** Balances copied from the statement. A row left blank is not written. */
export function BrBalancesForm({ positions, assets, onSave, onCancel }: Props) {
  const t = useTranslations('brInvestments');
  const { formatDate } = useDateFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [isSaving, setSaving] = useState(false);

  const rows = Object.entries(typed)
    .filter(([, value]) => value.grossBalance !== undefined || value.netBalance !== undefined)
    .map(([applicationId, value]) => ({
      applicationId,
      grossBalance: value.grossBalance ?? null,
      netBalance: value.netBalance ?? null,
    }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    await onSave({ valuationDate: date, rows });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-gray-500 dark:text-gray-400">{t('balances.text')}</p>
      <div className="sm:max-w-xs">
        <DateInput id="br-balance-date" label={t('balances.date')} value={date} onDateChange={setDate} />
      </div>
      {positions.map((position) => {
        const asset = assets.find((entry) => entry.id === position.assetId);
        if (!asset) return null;
        const places = entryDecimalPlaces(asset.currencyCode);
        const set = (patch: Typed) =>
          setTyped((previous) => ({
            ...previous,
            [position.id]: { ...previous[position.id], ...patch },
          }));
        return (
          <fieldset key={position.id} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">
              {asset.name} -{' '}
              {position.applicationDate
                ? formatDate(position.applicationDate)
                : t('positions.aggregate')}
            </legend>
            <CurrencyInput
              id={`br-gross-${position.id}`}
              label={t('positions.gross')}
              decimalPlaces={places}
              allowNegative={false}
              value={typed[position.id]?.grossBalance}
              onChange={(grossBalance) => set({ grossBalance })}
            />
            <CurrencyInput
              id={`br-net-${position.id}`}
              label={t('positions.net')}
              decimalPlaces={places}
              allowNegative={false}
              value={typed[position.id]?.netBalance}
              onChange={(netBalance) => set({ netBalance })}
            />
          </fieldset>
        );
      })}
      <FormActions
        onCancel={onCancel}
        submitLabel={t('balances.save')}
        isSubmitting={isSaving}
        submitDisabled={rows.length === 0 || !date}
      />
    </form>
  );
}
