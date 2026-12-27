'use client';

import { InstallmentFields } from './InstallmentFields';
import type { TransactionFormModel } from './useTransactionFormModel';

/** The installment field of either transaction form layout, over the model. */
export function InstallmentEntry({ installments }: { installments: TransactionFormModel['installments'] }) {
  const { state, setCount, firstChargeDate, setFirstChargeDate, ...rest } = installments;
  if (state === 'hidden') return null;
  return (
    <InstallmentFields
      {...rest}
      state={state}
      onCountChange={setCount}
      firstChargeDate={firstChargeDate}
      onFirstChargeDateChange={setFirstChargeDate}
    />
  );
}
