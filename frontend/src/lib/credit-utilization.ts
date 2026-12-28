import { Account } from '@/types/account';
import { chartColors } from '@/lib/chart-colors';
import { accountCarriesBalance } from '@/lib/account-carries-balance';
import { moneyDecimalsForCurrency, roundMoney, sumMoney } from '@/lib/format';

/**
 * Only credit cards and lines of credit with a positive credit limit have a
 * meaningful utilization figure (used / available credit). Shared by the Credit
 * Utilization report and its dashboard widgets.
 *
 * A closed card still owing a balance stays in whatever limit it recorded: the
 * debt is still the user's and still counts in net worth, so leaving it out
 * would understate what is drawn (`accountCarriesBalance`). Its limit is gone,
 * so `effectiveCreditLimit` counts it as zero. A closed card at zero is out,
 * and so is one closed holding a credit (a positive balance is owed to the
 * user, not drawn, so it would otherwise read as fully used).
 */
export const isCreditAccount = (account: Account): boolean =>
  (account.accountType === 'CREDIT_CARD' || account.accountType === 'LINE_OF_CREDIT') &&
  (account.isClosed
    ? accountCarriesBalance(account) && Number(account.currentBalance) < 0
    : account.creditLimit != null && account.creditLimit > 0);

/**
 * The credit an account still offers: its recorded limit while it is open,
 * zero once it is closed. A closed card's balance is still owed, but nothing
 * can be drawn against it, so counting its old limit would inflate available
 * credit and flatter the utilization figure.
 */
export function effectiveCreditLimit(account: Account): number {
  return account.isClosed ? 0 : Number(account.creditLimit) || 0;
}

/**
 * The credit an account still offers, the one reader of it (INV-CREDIT-001).
 *
 * An open account reads the server's `availableCredit`, which counts the
 * installments still to come (`creditLimit + currentBalance +
 * pendingInstallmentsTotal`); no surface recomputes it from the limit. Signed:
 * a card over its limit, or with a limit out of date, reads negative.
 *
 * A closed account offers no limit (`effectiveCreditLimit`), so what it offers
 * is what it owes, negated: its balance and its installments still to come.
 * The server's figure would count the limit it recorded before it was closed.
 *
 * `null` is unknown: an open account without a positive limit, or a response
 * that did not carry the figure. Never read as zero.
 */
export function availableCreditOf(account: Account): number | null {
  if (account.isClosed) {
    const pending = account.pendingInstallmentsTotal;
    if (typeof pending !== 'number') return null;
    return sumMoney(
      [Number(account.currentBalance), pending],
      moneyDecimalsForCurrency(account.currencyCode),
    );
  }
  return typeof account.availableCredit === 'number' ? account.availableCredit : null;
}

/**
 * What is drawn against the limit: the limit less what is still available,
 * so a purchase in installments counts in full from the day it is made.
 * `null` when the available figure is unknown.
 */
export function creditUsedOf(account: Account): number | null {
  const available = availableCreditOf(account);
  if (available === null) return null;
  return roundMoney(
    effectiveCreditLimit(account) - available,
    moneyDecimalsForCurrency(account.currencyCode),
  );
}

/**
 * Utilization as a percentage of the limit; a closed account owing anything
 * reads as fully used (it has no limit left to divide by), an open one without
 * a limit as 0%. `null` when what is used is unknown.
 */
export function creditUtilizationPercentOf(account: Account): number | null {
  // An open account without a positive limit has nothing to divide by and
  // nothing drawn against a limit: 0%, the rule `isCreditAccount` relies on.
  if (!account.isClosed && effectiveCreditLimit(account) <= 0) return 0;
  const used = creditUsedOf(account);
  if (used === null) return null;
  const limit = effectiveCreditLimit(account);
  if (limit > 0) return (used / limit) * 100;
  return used > 0 ? 100 : 0;
}

/**
 * Utilization thresholds drive the colour: low (green), moderate (amber), high
 * (red); an unknown one is neutral. 30% / 75% mirror the common "keep utilization under 30%" guidance.
 */
export function utilizationColour(percent: number | null): string {
  // An unknown utilization is drawn neutral, never as the "low" green.
  if (percent === null) return chartColors.axis;
  if (percent >= 75) return chartColors.expense;
  if (percent >= 30) return chartColors.warning;
  return chartColors.income;
}

export interface CreditUtilizationRow {
  id: string;
  name: string;
  accountType: Account['accountType'];
  currencyCode: string;
  /**
   * Amounts in the display currency, or `null` when no rate for this account's
   * currency was available. The *percentage* is computed natively and is always
   * known -- utilisation is a ratio within one currency, so it needs no rate.
   */
  limit: number | null;
  used: number | null;
  available: number | null;
  /**
   * `null` when the account's available credit is unknown (the response did
   * not carry it); `limit` is then known and `used` and `available` are null.
   */
  utilizationPercent: number | null;
}

export interface CreditUtilizationTotals {
  limit: number;
  used: number;
  available: number;
  utilizationPercent: number;
  /**
   * Currencies excluded from the money totals for want of a rate. Non-empty
   * means `limit`, `used` and `available` are subtotals -- and that
   * `utilizationPercent`, being their ratio, describes only the included
   * accounts.
   */
  missingCurrencies: string[];
  /** Number of accounts left out of the totals (a component count, not a currency count). */
  excludedCount: number;
  /**
   * Accounts left out because their available credit is unknown, by name: a
   * second reason, with its own repair, beside a missing rate.
   */
  unknownAccounts: string[];
}

/**
 * Per-account utilization rows, all amounts converted into `displayCurrency`.
 * Liability balances are stored negative when money is owed, so the magnitude
 * of the balance is the amount drawn.
 */
export function computeCreditRows(
  accounts: Account[],
  convert: (value: number, from: string, to: string) => number | null,
  displayCurrency: string,
): CreditUtilizationRow[] {
  return accounts.map((account) => {
    const limitNative = effectiveCreditLimit(account);
    // The server's available credit, which counts the installments to come:
    // used is the limit less it, never the balance alone (INV-CREDIT-001).
    const availableNative = availableCreditOf(account);
    const usedNative = creditUsedOf(account);
    const convertKnown = (value: number | null) =>
      value === null ? null : convert(value, account.currencyCode, displayCurrency);
    const limit = convert(limitNative, account.currencyCode, displayCurrency);
    return {
      id: account.id,
      name: account.name,
      accountType: account.accountType,
      currencyCode: account.currencyCode,
      limit,
      // A missing rate leaves every amount unknown, as before.
      used: limit === null ? null : convertKnown(usedNative),
      available: limit === null ? null : convertKnown(availableNative),
      utilizationPercent: creditUtilizationPercentOf(account),
    };
  });
}

export function computeCreditTotals(
  rows: CreditUtilizationRow[],
): CreditUtilizationTotals {
  // A row with no rate contributes nothing and is named, rather than being
  // counted as a zero limit and a zero balance -- which would quietly improve
  // the utilisation figure the widget exists to warn about. A row whose
  // available credit is unknown is left out the same way, named apart.
  const missing = new Set<string>();
  const unknownAccounts: string[] = [];
  let excludedCount = 0;
  const limits: number[] = [];
  const useds: number[] = [];
  const availables: number[] = [];
  for (const row of rows) {
    if (row.limit === null) {
      missing.add(row.currencyCode);
      excludedCount += 1;
      continue;
    }
    if (row.used === null || row.available === null) {
      unknownAccounts.push(row.name);
      excludedCount += 1;
      continue;
    }
    limits.push(row.limit);
    useds.push(row.used);
    availables.push(row.available);
  }
  const limit = sumMoney(limits);
  const used = sumMoney(useds);
  return {
    limit,
    used,
    available: sumMoney(availables),
    // Only closed cards leave the limit at zero; what they owe is fully used,
    // as on their own rows, not 0%.
    utilizationPercent: limit > 0 ? (used / limit) * 100 : used > 0 ? 100 : 0,
    missingCurrencies: [...missing],
    excludedCount,
    unknownAccounts,
  };
}
