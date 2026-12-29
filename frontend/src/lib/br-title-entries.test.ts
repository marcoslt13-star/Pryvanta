import { describe, expect, it } from 'vitest';
import { brTitleEntries } from './br-title-entries';

const position = (over: object) => ({
  id: 'p1',
  loadId: 'l1',
  assetId: 'a1',
  accountId: 'c1',
  applicationDate: '2025-06-15',
  amount: 20000,
  quantity: 20,
  purchaseCosts: null,
  referenceDate: '2026-12-28',
  interestReceived: 1450,
  ...over,
});

describe('brTitleEntries', () => {
  it('lists each purchase entered as held, and the interest of a load once', () => {
    const entries = brTitleEntries(
      [position({}), position({ id: 'p2', applicationDate: '2025-07-01', quantity: null })] as never,
      [],
      [{ id: 'a1', name: 'CRA', currencyCode: 'BRL' }] as never,
    );

    expect(entries.map((e) => [e.action, e.date, e.total, e.price])).toEqual([
      ['INTEREST', '2026-12-28', 1450, null],
      ['BUY', '2025-07-01', 20000, null],
      ['BUY', '2025-06-15', 20000, 1000],
    ]);
  });

  it('leaves a reversed movement out', () => {
    const movement = { id: 'm1', assetId: 'a1', accountId: 'c1', eventType: 'FEE', tradeDate: '2026-01-01', gross: 0, incomeTax: 0, iof: 0, fees: 10, reversed: true };

    expect(brTitleEntries([], [movement] as never, [])).toEqual([]);
  });
});
