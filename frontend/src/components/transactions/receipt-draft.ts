import type { Account } from '@/types/account';
import type { ReceiptReading } from '@/lib/receipts';
import type { TransactionFormDraft } from './transaction-form-draft';

/**
 * The form entry a read receipt proposes. A field that was not read is left
 * out, never filled with a stand-in. A currency other than the account's (or,
 * with no account yet, one no open account holds) is a foreign-currency entry.
 */
export function receiptDraft(
  reading: ReceiptReading,
  accounts: Account[],
  defaultCurrency: string,
): TransactionFormDraft {
  const account = accounts.find((a) => a.id === reading.accountId);
  const currency = reading.currencyCode;
  const foreign =
    !!currency &&
    (account
      ? currency !== account.currencyCode
      : currency !== defaultCurrency &&
        !accounts.some((a) => !a.isClosed && a.currencyCode === currency));
  const signed =
    reading.amount === null
      ? undefined
      : reading.isRefund
        ? reading.amount
        : -reading.amount;

  return {
    mode: 'normal',
    ...(account ? { accountId: account.id } : {}),
    ...(reading.date ? { date: reading.date } : {}),
    ...(reading.payeeId ? { payeeId: reading.payeeId } : {}),
    ...(reading.payeeName ? { payeeName: reading.payeeName } : {}),
    ...(reading.categoryId ? { categoryId: reading.categoryId } : {}),
    ...(reading.description ? { description: reading.description } : {}),
    ...(reading.tagIds.length > 0 ? { tagIds: reading.tagIds } : {}),
    ...(signed === undefined
      ? {}
      : foreign
        ? { originalCurrencyCode: currency, originalAmount: signed }
        : { amount: signed }),
  };
}
