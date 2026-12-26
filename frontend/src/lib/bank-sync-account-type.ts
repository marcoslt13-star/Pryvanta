import type { AccountType } from '@/types/account';

/**
 * The bank account types a label is written for: `CACC` a current account,
 * `CARD`, `SVGS` savings and `LOAN`. Any other code the bank sends is shown as
 * "Account type {code}" rather than guessed at.
 */
export const KNOWN_BANK_ACCOUNT_TYPES = ['CACC', 'CARD', 'SVGS', 'LOAN'] as const;
export type KnownBankAccountType = (typeof KNOWN_BANK_ACCOUNT_TYPES)[number];

/** The code as the catalog and the comparisons below spell it: trimmed, upper case. */
export function normalizeBankAccountType(code: string | null | undefined): string | null {
  const normalized = code?.trim().toUpperCase();
  return normalized ? normalized : null;
}

export function isKnownBankAccountType(code: string | null): code is KnownBankAccountType {
  return code !== null && (KNOWN_BANK_ACCOUNT_TYPES as readonly string[]).includes(code);
}

/**
 * The Pryvanta account type a new account created from a bank account starts as
 * (spec section 5a): a card is a credit card, savings savings, a loan a loan,
 * and anything else, or nothing stated, a chequing account. The user can change
 * it in the form.
 */
export function suggestedAccountType(bankType: string | null | undefined): AccountType {
  switch (normalizeBankAccountType(bankType)) {
    case 'CARD':
      return 'CREDIT_CARD';
    case 'SVGS':
      return 'SAVINGS';
    case 'LOAN':
      return 'LOAN';
    default:
      return 'CHEQUING';
  }
}

/**
 * Which way a bank account and a Pryvanta account disagree about being a card:
 *
 * - `bankCard`: the bank says CARD and the Pryvanta account is not a credit card;
 * - `pryvantaCard`: the Pryvanta account is a credit card and the bank says it is
 *   another kind of account;
 * - `null`: they agree, or the bank did not say (an unstated type is no claim,
 *   so it is never a mismatch).
 *
 * A card's rows linked to a chequing account is the mistake this exists to stop.
 */
export type AccountTypeMismatch = 'bankCard' | 'pryvantaCard';

export function accountTypeMismatch(
  bankType: string | null | undefined,
  pryvantaType: AccountType | null | undefined,
): AccountTypeMismatch | null {
  const bank = normalizeBankAccountType(bankType);
  if (bank === null || !pryvantaType) return null;
  if (bank === 'CARD' && pryvantaType !== 'CREDIT_CARD') return 'bankCard';
  if (bank !== 'CARD' && pryvantaType === 'CREDIT_CARD') return 'pryvantaCard';
  return null;
}

/**
 * Whether a Pryvanta account of this type may be linked to a bank account. A
 * crypto wallet holds a coin, which no bank feed reports, and the server
 * refuses the link (`docs/specs/crypto-accounts.md` decision 7); offering it
 * in the picker would only lead to that refusal.
 */
export function isBankSyncEligibleAccountType(type: AccountType | null | undefined): boolean {
  return type !== 'CRYPTO';
}
