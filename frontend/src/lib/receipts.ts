import apiClient from './api';
import { invalidateBalanceCaches } from './apiCache';
import type { AttachmentPayload } from '@/types/ai';

export interface ReceiptReading {
  date: string | null;
  amount: number | null;
  isRefund: boolean;
  currencyCode: string | null;
  merchantName: string | null;
  cardLast4: string | null;
  categoryId: string | null;
  payeeId: string | null;
  payeeName: string | null;
  accountId: string | null;
  description: string | null;
  tagIds: string[];
  possibleDuplicate: boolean;
}

export type ReceiptReadResponse =
  | { ok: true; receipt: ReceiptReading }
  | { ok: false; reason: 'unreadable' };

/** A local model can take minutes on its first image. */
const READ_TIMEOUT_MS = 300000;

export const receiptsApi = {
  read: async (attachment: AttachmentPayload): Promise<ReceiptReadResponse> => {
    const response = await apiClient.post<ReceiptReadResponse>(
      '/ai/receipts/read',
      { attachment },
      { timeout: READ_TIMEOUT_MS },
    );
    return response.data;
  },

  /** Remember the card and the printed shop name of a saved entry. */
  learn: async (data: {
    transactionId: string;
    cardLast4?: string;
    merchantName?: string;
  }): Promise<void> => {
    await apiClient.post('/ai/receipts/learn', data);
    // The account now carries the card: the cached account list is stale.
    invalidateBalanceCaches();
  },
};
