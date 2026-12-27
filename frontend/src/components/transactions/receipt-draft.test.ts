import { describe, it, expect } from 'vitest';
import type { Account } from '@/types/account';
import type { ReceiptReading } from '@/lib/receipts';
import { receiptDraft } from './receipt-draft';

const accounts = [
  { id: 'a1', currencyCode: 'EUR', isClosed: false },
] as Account[];

const reading: ReceiptReading = {
  date: '2026-12-18',
  amount: 41.3,
  isRefund: false,
  currencyCode: 'EUR',
  merchantName: 'MEDITERRANEAMENTE',
  cardLast4: '1125',
  categoryId: 'c1',
  payeeId: null,
  payeeName: 'MEDITERRANEAMENTE',
  accountId: 'a1',
  description: null,
  tagIds: [],
  possibleDuplicate: false,
};

describe('receiptDraft', () => {
  it('proposes an expense on the matched account', () => {
    expect(receiptDraft(reading, accounts, 'EUR')).toEqual({
      mode: 'normal',
      accountId: 'a1',
      date: '2026-12-18',
      payeeName: 'MEDITERRANEAMENTE',
      categoryId: 'c1',
      amount: -41.3,
    });
  });

  it("carries the last entry's description and tags", () => {
    const draft = receiptDraft(
      { ...reading, description: 'Weekly shop', tagIds: ['g1'] },
      accounts,
      'EUR',
    );
    expect(draft).toMatchObject({ description: 'Weekly shop', tagIds: ['g1'] });
  });

  it('keeps a refund positive', () => {
    expect(receiptDraft({ ...reading, isRefund: true }, accounts, 'EUR').amount).toBe(41.3);
  });

  it('leaves unread fields out', () => {
    const draft = receiptDraft(
      { ...reading, date: null, accountId: null, categoryId: null, payeeName: null },
      accounts,
      'EUR',
    );
    expect(draft).toEqual({ mode: 'normal', amount: -41.3 });
  });

  it('enters another currency as a foreign amount', () => {
    const draft = receiptDraft({ ...reading, currencyCode: 'GBP' }, accounts, 'EUR');
    expect(draft.originalCurrencyCode).toBe('GBP');
    expect(draft.originalAmount).toBe(-41.3);
    expect(draft.amount).toBeUndefined();
  });

  it('is not foreign with no account when an open account holds the currency', () => {
    expect(receiptDraft({ ...reading, accountId: null }, accounts, 'BRL').amount).toBe(-41.3);
  });
});
