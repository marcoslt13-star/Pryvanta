'use client';

import { useEffect, useState } from 'react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  installmentsApi,
  INSTALLMENT_MAX_COUNT,
  INSTALLMENT_MIN_COUNT,
  type InstallmentPreview,
  type InstallmentRow,
} from '@/lib/installments';
import { moneyDecimalsForCurrency, roundMoney, sumMoney } from '@/lib/format';

export interface InstallmentPlanInput {
  /** False while the field is hidden or disabled: no preview is asked for. */
  active: boolean;
  accountId: string;
  purchaseDate: string;
  /** The purchase total, negative. */
  amount: number | undefined;
  count: number;
  currencyCode: string;
  /** Interval cards only; empty for the purchase date. */
  firstChargeDate?: string;
}

export type InstallmentPlanStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface InstallmentPlan {
  /** `idle` when no plan is asked for (count 1, a positive amount, hidden). */
  status: InstallmentPlanStatus;
  /** The preview of the current request, never an earlier one. */
  preview: InstallmentPreview | null;
  /** The list as the person edited it, seeded from the preview. */
  rows: InstallmentRow[] | null;
  setRowDate: (index: number, date: string) => void;
  setRowAmount: (index: number, amount: number | undefined) => void;
  /** The running sum of the list and its difference from the total. */
  sum: number | null;
  difference: number | null;
  /** The list may be confirmed: every row dated and negative, the sum equal to the total. */
  confirmable: boolean;
  retry: () => void;
}

interface PlanRequest {
  accountId: string;
  purchaseDate: string;
  amount: number;
  count: number;
  firstChargeDate: string;
}

const requestKey = (r: PlanRequest) =>
  `${r.accountId}|${r.purchaseDate}|${r.amount}|${r.count}|${r.firstChargeDate}`;

const parseRequestKey = (key: string): PlanRequest => {
  const [accountId, purchaseDate, amount, count, firstChargeDate] = key.split('|');
  return { accountId, purchaseDate, amount: Number(amount), count: Number(count), firstChargeDate };
};

/**
 * The installment plan the transaction form shows (spec section 10): asked of
 * the preview endpoint, re-seeded whenever the total, the purchase date, the
 * count or the account changes, and kept with the request that produced it so
 * an answer to an earlier request is never shown for the current one
 * (`docs/frontend/api-and-cache.md`). A failed preview is a failed request,
 * never an empty plan.
 */
export function useInstallmentPlan(input: InstallmentPlanInput): InstallmentPlan {
  const request: PlanRequest | null =
    input.active &&
    input.accountId &&
    input.purchaseDate &&
    input.amount !== undefined &&
    input.amount < 0 &&
    input.count >= INSTALLMENT_MIN_COUNT &&
    input.count <= INSTALLMENT_MAX_COUNT
      ? {
          accountId: input.accountId,
          purchaseDate: input.purchaseDate,
          amount: input.amount,
          count: input.count,
          firstChargeDate: input.firstChargeDate ?? '',
        }
      : null;
  const key = request ? requestKey(request) : null;
  // The key, a string, is what settles: a request object is new every render.
  const debouncedKey = useDebouncedValue(key, 300);

  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{
    key: string;
    attempt: number;
    preview: InstallmentPreview | null;
  } | null>(null);

  useEffect(() => {
    if (debouncedKey === null) return;
    let cancelled = false;
    const { firstChargeDate, ...requested } = parseRequestKey(debouncedKey);
    installmentsApi.preview({ ...requested, ...(firstChargeDate ? { firstChargeDate } : {}) }).then(
      (preview) => {
        if (!cancelled) setAnswer({ key: debouncedKey, attempt, preview });
      },
      () => {
        if (!cancelled) setAnswer({ key: debouncedKey, attempt, preview: null });
      },
    );
    return () => {
      cancelled = true;
    };
    // The key carries every field of the request; `attempt` is a retry.
  }, [debouncedKey, attempt]);

  const current = key !== null && answer?.key === key && answer.attempt === attempt ? answer : null;
  const status: InstallmentPlanStatus =
    key === null ? 'idle' : current === null ? 'loading' : current.preview ? 'ready' : 'error';
  const preview = status === 'ready' ? current!.preview : null;

  // The editable list belongs to the request too: a new preview re-seeds it.
  const [edited, setEdited] = useState<{ key: string; rows: InstallmentRow[] } | null>(null);
  if (preview && key !== null && edited?.key !== key) {
    setEdited({ key, rows: preview.installments.map((row) => ({ ...row })) });
  }
  const rows = preview && edited?.key === key ? edited.rows : null;

  const updateRow = (index: number, patch: Partial<InstallmentRow>) =>
    setEdited((prev) =>
      prev === null
        ? prev
        : { ...prev, rows: prev.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) },
    );

  const decimals = moneyDecimalsForCurrency(input.currencyCode);
  const amounts = rows?.map((row) => row.amount) ?? null;
  const sum = amounts && amounts.every(Number.isFinite) ? sumMoney(amounts, decimals) : null;
  const difference =
    sum !== null && input.amount !== undefined ? roundMoney(sum - input.amount, decimals) : null;
  const confirmable =
    rows !== null &&
    difference === 0 &&
    rows.every((row) => row.date !== '' && Number.isFinite(row.amount) && row.amount < 0);

  return {
    status,
    preview,
    rows,
    setRowDate: (index, date) => updateRow(index, { date }),
    setRowAmount: (index, amount) => updateRow(index, { amount: amount ?? Number.NaN }),
    sum,
    difference,
    confirmable,
    retry: () => setAttempt((n) => n + 1),
  };
}
