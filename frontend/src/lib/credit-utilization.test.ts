import { describe, it, expect } from 'vitest';
import { Account } from '@/types/account';
import { chartColors } from '@/lib/chart-colors';
import {
  availableCreditOf,
  creditUsedOf,
  creditUtilizationPercentOf,
  isCreditAccount,
  utilizationColour,
  computeCreditRows,
  computeCreditTotals,
} from './credit-utilization';

const account = (overrides: Partial<Account>): Account => {
  const fields = {
    id: 'a1',
    name: 'Card',
    accountType: 'CREDIT_CARD',
    accountSubType: 'NONE',
    currencyCode: 'USD',
    currentBalance: -500,
    creditLimit: 2000,
    isClosed: false,
    ...overrides,
  };
  // What the server returns (INV-CREDIT-001): limit + balance with nothing
  // pending, null without a positive limit; a test may override either.
  return {
    availableCredit:
      fields.creditLimit != null && fields.creditLimit > 0
        ? fields.creditLimit + fields.currentBalance
        : null,
    pendingInstallmentsTotal: 0,
    ...fields,
  } as unknown as Account;
};

// Identity converter for tests (no FX).
const noConvert = (v: number) => v;

describe('isCreditAccount', () => {
  it('accepts credit cards and lines of credit with a positive limit', () => {
    expect(isCreditAccount(account({}))).toBe(true);
    expect(isCreditAccount(account({ accountType: 'LINE_OF_CREDIT' }))).toBe(true);
  });

  it('rejects non-credit account types', () => {
    expect(isCreditAccount(account({ accountType: 'CHEQUING' }))).toBe(false);
  });

  it('rejects accounts without a positive limit', () => {
    expect(isCreditAccount(account({ creditLimit: 0 }))).toBe(false);
    expect(isCreditAccount(account({ creditLimit: null }))).toBe(false);
  });

  it('rejects a closed account at zero', () => {
    expect(isCreditAccount(account({ isClosed: true, currentBalance: 0 }))).toBe(false);
  });

  it('keeps a closed card that still owes a balance', () => {
    expect(isCreditAccount(account({ isClosed: true, currentBalance: -500 }))).toBe(true);
  });

  it('keeps a closed card owing a balance whatever limit it recorded', () => {
    expect(
      isCreditAccount(account({ isClosed: true, currentBalance: -500, creditLimit: null })),
    ).toBe(true);
  });

  it('rejects a closed card holding a credit, which is owed to the user, not drawn', () => {
    expect(isCreditAccount(account({ isClosed: true, currentBalance: 50 }))).toBe(false);
  });
});

describe('utilizationColour', () => {
  it('maps thresholds to income/warning/expense colours', () => {
    expect(utilizationColour(10)).toBe(chartColors.income);
    expect(utilizationColour(50)).toBe(chartColors.warning);
    expect(utilizationColour(90)).toBe(chartColors.expense);
    expect(utilizationColour(30)).toBe(chartColors.warning);
    expect(utilizationColour(75)).toBe(chartColors.expense);
  });
});

describe('computeCreditRows', () => {
  it('derives used/available/utilization from balance magnitude', () => {
    const rows = computeCreditRows([account({})], noConvert, 'USD');
    expect(rows[0]).toMatchObject({
      limit: 2000,
      used: 500,
      available: 1500,
      utilizationPercent: 25,
    });
  });

  it('treats a zero limit as zero utilization without dividing by zero', () => {
    const rows = computeCreditRows(
      [account({ creditLimit: 0, currentBalance: -100 })],
      noConvert,
      'USD',
    );
    expect(rows[0].utilizationPercent).toBe(0);
  });

  it('counts a closed card owing a balance at a zero limit, fully used', () => {
    const rows = computeCreditRows(
      [account({ isClosed: true, creditLimit: 2000, currentBalance: -250 })],
      noConvert,
      'USD',
    );
    expect(rows[0]).toMatchObject({
      limit: 0,
      used: 250,
      available: -250,
      utilizationPercent: 100,
    });
  });
});

describe('computeCreditTotals', () => {
  it('sums rows and computes overall utilization', () => {
    const rows = computeCreditRows(
      [
        account({ id: 'a', creditLimit: 1000, currentBalance: -500 }),
        account({ id: 'b', creditLimit: 1000, currentBalance: -100 }),
      ],
      noConvert,
      'USD',
    );
    const totals = computeCreditTotals(rows);
    expect(totals).toEqual({
      limit: 2000,
      used: 600,
      available: 1400,
      utilizationPercent: 30,
      missingCurrencies: [],
      excludedCount: 0,
      unknownAccounts: [],
    });
  });

  it('adds a closed card\'s balance to used credit but nothing to the limit', () => {
    const rows = computeCreditRows(
      [
        account({ id: 'open', creditLimit: 1000, currentBalance: -250 }),
        account({ id: 'closed', isClosed: true, creditLimit: 5000, currentBalance: -250 }),
      ],
      noConvert,
      'USD',
    );
    const totals = computeCreditTotals(rows);
    expect(totals).toMatchObject({
      limit: 1000,
      used: 500,
      available: 500,
      utilizationPercent: 50,
    });
  });

  it('reads only closed cards owing a balance as fully used, not 0%', () => {
    const rows = computeCreditRows(
      [account({ id: 'closed', isClosed: true, creditLimit: 5000, currentBalance: -250 })],
      noConvert,
      'USD',
    );
    expect(computeCreditTotals(rows)).toMatchObject({
      limit: 0,
      used: 250,
      utilizationPercent: 100,
    });
  });

  it('returns zero utilization for an empty set', () => {
    expect(computeCreditTotals([])).toEqual({
      limit: 0,
      used: 0,
      available: 0,
      utilizationPercent: 0,
      missingCurrencies: [],
      excludedCount: 0,
      unknownAccounts: [],
    });
  });

  /**
   * A row with no rate to the display currency used to be counted as a zero
   * limit with a zero balance, which *improves* the utilisation figure this
   * module exists to warn about: 90% drawn on an unconvertible card disappeared
   * from the ratio entirely rather than being reported as unmeasured.
   */
  it('excludes an unconvertible row and names its currency', () => {
    const rows = computeCreditRows(
      [
        account({ id: 'a', creditLimit: 1000, currentBalance: -300, currencyCode: 'USD' }),
        account({ id: 'b', creditLimit: 1000, currentBalance: -900, currencyCode: 'EUR' }),
      ],
      // Knows USD only.
      (value, from) => (from === 'USD' ? value : null),
      'USD',
    );
    const totals = computeCreditTotals(rows);

    expect(totals.limit).toBe(1000);
    expect(totals.used).toBe(300);
    expect(totals.utilizationPercent).toBe(30);
    expect(totals.missingCurrencies).toEqual(['EUR']);
    expect(totals.excludedCount).toBe(1);
  });

  // Utilisation is a ratio inside one currency, so it needs no rate and stays
  // known even when the money figures do not.
  it('keeps a row percentage when its money figures are unknown', () => {
    const rows = computeCreditRows(
      [account({ id: 'b', creditLimit: 1000, currentBalance: -900, currencyCode: 'EUR' })],
      () => null,
      'USD',
    );
    expect(rows[0].utilizationPercent).toBe(90);
    expect(rows[0].limit).toBeNull();
    expect(rows[0].used).toBeNull();
  });
});

describe('availableCreditOf (INV-CREDIT-001)', () => {
  it("reads an open card's server figure, which counts the installments still to come", () => {
    // Spec section 6.1, 2026-10-10: limit 5,000, balance -1,000, -1,200 pending.
    const card = account({
      creditLimit: 5000,
      currentBalance: -1000,
      availableCredit: 2800,
      pendingInstallmentsTotal: -1200,
    });
    expect(availableCreditOf(card)).toBe(2800);
    expect(creditUsedOf(card)).toBe(2200);
    expect(creditUtilizationPercentOf(card)).toBe(44);
  });

  it('keeps a negative figure negative', () => {
    const card = account({ availableCredit: -250 });
    expect(availableCreditOf(card)).toBe(-250);
    expect(creditUsedOf(card)).toBe(2250);
  });

  it('is unknown, never zero, when the response lacks it', () => {
    const card = account({ availableCredit: undefined });
    expect(availableCreditOf(card)).toBeNull();
    expect(creditUsedOf(card)).toBeNull();
    expect(creditUtilizationPercentOf(card)).toBeNull();
  });

  it('reads a closed card as what it owes, installments included, not its old limit', () => {
    const card = account({
      isClosed: true,
      creditLimit: 5000,
      currentBalance: -250,
      availableCredit: 4350,
      pendingInstallmentsTotal: -400,
    });
    expect(availableCreditOf(card)).toBe(-650);
    expect(creditUsedOf(card)).toBe(650);
    expect(creditUtilizationPercentOf(card)).toBe(100);
  });

  it('rows and totals read the server figure, and leave out and name an account without it', () => {
    const rows = computeCreditRows(
      [
        account({ id: 'a', name: 'Pending', creditLimit: 1000, currentBalance: -100, availableCredit: 500, pendingInstallmentsTotal: -400 }),
        account({ id: 'b', name: 'Unknown', creditLimit: 1000, currentBalance: -100, availableCredit: undefined }),
      ],
      noConvert,
      'USD',
    );
    expect(rows[0]).toMatchObject({ limit: 1000, used: 500, available: 500, utilizationPercent: 50 });
    expect(rows[1]).toMatchObject({ limit: 1000, used: null, available: null, utilizationPercent: null });
    const totals = computeCreditTotals(rows);
    expect(totals).toMatchObject({
      limit: 1000,
      used: 500,
      available: 500,
      excludedCount: 1,
      missingCurrencies: [],
      unknownAccounts: ['Unknown'],
    });
  });

  it('draws an unknown utilization neutral, never as the low green', () => {
    expect(utilizationColour(null)).toBe(chartColors.axis);
  });
});
