import apiClient from './api';
import { invalidateBalanceCaches } from './apiCache';
import type { Transaction } from '@/types/transaction';
import type { Account } from '@/types/account';

/**
 * Credit card installment purchases (docs/specs/credit-card-installments.md,
 * section 8): the preview the form seeds its plan from and the group create.
 */

/** The smallest and largest count a purchase is split into (spec section 4). */
export const INSTALLMENT_MIN_COUNT = 2;
export const INSTALLMENT_MAX_COUNT = 99;

/**
 * Whether the transaction form shows the "Number of installments" field
 * (spec section 10): only on a new entry, in normal mode, on the user's own
 * credit card. It is shown whatever the amount, 1 meaning a single purchase;
 * the plan is asked for only past 1 and for an expense, the sign coming from
 * the category as on any entry. Hidden in transfer and split modes, on an
 * edit (an installment is edited through its group's dialog) and on any other
 * account. `foreign` hides it too, but the form says why: the server refuses a
 * purchase in installments entered in another currency. A card without its
 * closing or due day shows it disabled, naming the setting.
 */
export type InstallmentFieldState = 'hidden' | 'foreign' | 'disabled' | 'enabled';

export function installmentFieldState(input: {
  isNew: boolean;
  mode: 'normal' | 'split' | 'transfer';
  /** Entered in a currency other than the account's: the server refuses it. */
  isForeign: boolean;
  account:
    | Pick<Account, 'accountType' | 'isJoint' | 'statementSettlementDay' | 'statementDueDay' | 'installmentIntervalDays'>
    | undefined;
}): InstallmentFieldState {
  const { isNew, mode, isForeign, account } = input;
  if (!isNew || mode !== 'normal' || !account) return 'hidden';
  // A joint card belongs to its owner, and a purchase in installments is
  // written by the card's owner only.
  if (account.accountType !== 'CREDIT_CARD' || account.isJoint) return 'hidden';
  if (isForeign) return 'foreign';
  // A card that charges every N days needs no statement days (spec 3.3).
  if (account.installmentIntervalDays) return 'enabled';
  if (account.statementSettlementDay == null || account.statementDueDay == null) return 'disabled';
  return 'enabled';
}

export interface InstallmentRow {
  number: number;
  /** The installment's due date, `YYYY-MM-DD`. */
  date: string;
  /** Negative: a purchase. */
  amount: number;
}

export interface InstallmentPreviewRequest {
  accountId: string;
  purchaseDate: string;
  /** The total actually paid, negative. */
  amount: number;
  count: number;
  /** Interval cards only; the purchase date when omitted. */
  firstChargeDate?: string;
}

export interface InstallmentPreview {
  installments: InstallmentRow[];
}

export interface CreateInstallmentsRequest extends InstallmentPreviewRequest {
  /** Chosen by the client once per purchase, so a retried create writes one group. */
  groupId: string;
  payeeId?: string;
  payeeName?: string;
  categoryId?: string;
  description?: string;
  referenceNumber?: string;
  tagIds?: string[];
  /** The list the person confirmed, in order, possibly edited. */
  installments: InstallmentRow[];
}

export interface InstallmentCreateResult {
  groupId: string;
  /** False when the group was already written (a retry): nothing was written now. */
  created: boolean;
  /** The group's rows, installment 1 first. */
  transactions: Transaction[];
}

export interface InstallmentGroupDeleteResult {
  deleted: number;
  keptReconciled: number;
}

export const installmentsApi = {
  /** Every unreconciled installment of the purchase; reconciled ones are kept. */
  deleteGroup: async (groupId: string): Promise<InstallmentGroupDeleteResult> => {
    const response = await apiClient.delete<InstallmentGroupDeleteResult>(
      `/transactions/installments/${groupId}`,
    );
    invalidateBalanceCaches();
    return response.data;
  },

  /**
   * The plan. Writes nothing; it invalidates the balance caches only because
   * the balance-cache guard holds every POST to it, and a needless refetch is
   * the safe side of that rule.
   */
  preview: async (data: InstallmentPreviewRequest): Promise<InstallmentPreview> => {
    const response = await apiClient.post<InstallmentPreview>(
      '/transactions/installments/preview',
      data,
    );
    invalidateBalanceCaches();
    return response.data;
  },

  create: async (data: CreateInstallmentsRequest): Promise<InstallmentCreateResult> => {
    const response = await apiClient.post<InstallmentCreateResult>(
      '/transactions/installments',
      data,
    );
    invalidateBalanceCaches();
    return response.data;
  },
};
