'use client';

import { MutableRefObject, useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FieldErrors, Resolver, useForm, useWatch } from 'react-hook-form';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { DateInput } from '@/components/ui/DateInput';
import { NumericInput } from '@/components/ui/NumericInput';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Button } from '@/components/ui/Button';
import { FormActions } from '@/components/ui/FormActions';
import { useFormSubmitRef } from '@/hooks/useFormSubmitRef';
import { useFormDirtyNotify } from '@/hooks/useFormDirtyNotify';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { entryDecimalPlaces } from '@/lib/format';
import {
  BrField,
  BrFormKind,
  BrFormValues,
  brDetailFields,
  brSections,
} from '@/lib/br-asset-fields';
import {
  brRatePlaces,
  initialBrValues,
  suggestBrName,
  toBrAssetPayload,
  validateBrValues,
} from '@/lib/br-asset-form';
import { BrAsset, BrAssetData } from '@/types/br-asset';
import { BrAssetSummary } from './BrAssetSummary';

interface BrAssetFormProps {
  kind: BrFormKind;
  asset?: BrAsset;
  /** The saved titles, for the likely-duplicate warning. */
  assets: readonly BrAsset[];
  /** Codes offered besides BRL and the title's own, for a fund. */
  currencyCodes: readonly string[];
  onSubmit: (data: BrAssetData) => Promise<void>;
  onCancel: () => void;
  /** Back to the choice of form; only while creating. */
  onBack?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  submitRef?: MutableRefObject<(() => void) | null>;
}

const GRID = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
const SECTION = 'border-t border-gray-200 dark:border-gray-700 pt-6';
const HEADING = 'text-base font-semibold text-gray-900 dark:text-gray-100';

export function BrAssetForm({
  kind,
  asset,
  assets,
  currencyCodes,
  onSubmit,
  onCancel,
  onBack,
  onDirtyChange,
  submitRef,
}: BrAssetFormProps) {
  const t = useTranslations('brInvestments');
  const { formatPercent } = useNumberFormat();
  const rateText = useCallback(
    (rate: number) => formatPercent(rate, brRatePlaces(rate)),
    [formatPercent],
  );
  // The suggestion follows the fields until the reader writes their own name.
  const [isNameTyped, setNameTyped] = useState(
    () => !!asset && asset.name !== suggestBrName(initialBrValues(kind, asset), rateText),
  );
  const [isDetailsOpen, setDetailsOpen] = useState(false);
  const nameOf = useCallback(
    (values: BrFormValues) =>
      kind === 'fund' || isNameTyped ? values.name : suggestBrName(values, rateText),
    [kind, isNameTyped, rateText],
  );

  const resolver: Resolver<BrFormValues> = async (values) => {
    const found = validateBrValues(values, nameOf(values));
    const errors = Object.fromEntries(
      Object.entries(found).map(([key, message]) => [
        key,
        { type: 'validate', message: t(`validation.${message}`) },
      ]),
    ) as FieldErrors<BrFormValues>;
    return Object.keys(found).length ? { values: {}, errors } : { values, errors: {} };
  };

  const {
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty, isSubmitted },
  } = useForm<BrFormValues>({ resolver, defaultValues: initialBrValues(kind, asset) });
  // `useWatch` answers every field once registered; the defaults make it whole.
  const values = useWatch({ control }) as BrFormValues;
  const name = nameOf(values);

  const set = (key: BrField['key'], value: unknown) =>
    setValue(key, value as never, { shouldDirty: true, shouldValidate: isSubmitted });

  const handleValid = useCallback(
    (data: BrFormValues) => onSubmit(toBrAssetPayload(data, nameOf(data))),
    [onSubmit, nameOf],
  );
  // A field marked inside the closed details would be an error nobody can see.
  const handleInvalid = (found: FieldErrors<BrFormValues>) => {
    if (brDetailFields(kind, values).some((entry) => found[entry.key])) setDetailsOpen(true);
  };

  useFormDirtyNotify(isDirty, onDirtyChange);
  useFormSubmitRef(submitRef, handleSubmit, handleValid);

  const optionLabel = (entry: BrField, value: string) => {
    if (value === '') return t('option.confirm');
    if (entry.key === 'product') return t(`product.${value}`);
    return t(`option.${entry.key}.${value}`);
  };

  const drawControl = (entry: BrField) => {
    const id = `br-${entry.key}`;
    const label = `${t(`field.${entry.label ?? entry.key}`)}${entry.required ? ' *' : ''}`;
    const error = errors[entry.key]?.message;
    const value = entry.key === 'name' ? name : values[entry.key];
    const asText = value === null || value === undefined ? '' : String(value);
    switch (entry.type) {
      case 'select':
        return (
          <Select
            id={id}
            label={label}
            value={asText}
            error={error}
            onChange={(e) => set(entry.key, e.target.value)}
            options={
              entry.key === 'currencyCode'
                ? [...new Set(['BRL', ...currencyCodes, asText])].map((code) => ({
                    value: code,
                    label: code,
                  }))
                : (entry.options ?? []).map((option) => ({
                    value: option,
                    label: optionLabel(entry, option),
                  }))
            }
          />
        );
      case 'date':
        return (
          <DateInput
            id={id}
            label={label}
            value={asText}
            error={error}
            onDateChange={(date) => set(entry.key, date)}
          />
        );
      case 'money':
        return (
          <CurrencyInput
            id={id}
            label={label}
            error={error}
            decimalPlaces={entryDecimalPlaces(values.currencyCode)}
            allowNegative={false}
            value={typeof value === 'number' ? value : undefined}
            onChange={(next) => set(entry.key, next ?? null)}
          />
        );
      case 'rate':
      case 'integer':
        return (
          <NumericInput
            id={id}
            label={label}
            error={error}
            decimalPlaces={entry.type === 'rate' ? 4 : 0}
            allowNegative={entry.signed}
            value={typeof value === 'number' ? value : undefined}
            onChange={(next) => set(entry.key, next ?? null)}
          />
        );
      default:
        return (
          <Input
            id={id}
            label={label}
            value={asText}
            error={error}
            maxLength={entry.maxLength}
            onChange={(e) => set(entry.key, e.target.value)}
          />
        );
    }
  };

  const draw = (entry: BrField) => (
    <div key={entry.key} className={entry.wide ? 'sm:col-span-2' : undefined}>
      {drawControl(entry)}
      {entry.hint && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t(`hint.${entry.hint}`)}</p>
      )}
    </div>
  );

  const errorCount = Object.keys(errors).length;

  return (
    <form onSubmit={handleSubmit(handleValid, handleInvalid)} noValidate>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {brSections(kind, values).map((section, index) => (
            <section key={section.key} className={index ? SECTION : undefined}>
              <h3 className={`${HEADING} mb-3`}>{t(`section.${section.key}`)}</h3>
              <div className={GRID}>{section.fields.map(draw)}</div>
            </section>
          ))}

          {kind !== 'fund' && (
            <section className={SECTION}>
              <Input
                id="br-name"
                label={t('field.name')}
                maxLength={255}
                error={errors.name?.message}
                value={name}
                onChange={(e) => {
                  setNameTyped(e.target.value !== '');
                  set('name', e.target.value);
                }}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {t(isNameTyped ? 'hint.ownName' : 'hint.suggestedName')}{' '}
                {isNameTyped && (
                  <button
                    type="button"
                    onClick={() => setNameTyped(false)}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {t('hint.restoreName')}
                  </button>
                )}
              </p>
            </section>
          )}

          <details
            open={isDetailsOpen}
            onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
            className={SECTION}
          >
            <summary className={`${HEADING} cursor-pointer`}>
              {t('section.details')}{' '}
              <span className="text-sm font-normal text-gray-500 dark:text-gray-400">
                {t('section.optional')}
              </span>
            </summary>
            <div className={`${GRID} mt-4`}>{brDetailFields(kind, values).map(draw)}</div>
          </details>
        </div>

        <BrAssetSummary values={values} name={name} assets={assets} editingId={asset?.id} />
      </div>

      {errorCount > 0 && (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
          {t('validation.check', { count: errorCount })}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-end justify-end gap-3">
        {onBack && (
          <Button type="button" variant="outline" onClick={onBack} className="mr-auto">
            {t('form.back')}
          </Button>
        )}
        <FormActions
          className="pt-0"
          onCancel={onCancel}
          submitLabel={asset ? t('form.submitUpdate') : t('form.submitCreate')}
          isSubmitting={isSubmitting}
        />
      </div>
    </form>
  );
}
