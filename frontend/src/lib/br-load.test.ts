import { describe, it, expect } from 'vitest';
import type { BrPosition } from '@/types/br-position';
import { brEntryDeletion } from './br-load';

const position = (id: string, date: string): BrPosition => ({
  id,
  loadId: 'l1',
  assetId: 'x',
  accountId: 'a',
  applicationDate: date,
  integralisationDate: null,
  amount: 100,
  quantity: 2,
  purchaseCosts: null,
  contractedRate: 6.19,
  isAggregate: false,
  referenceDate: '2026-01-01',
  interestReceived: 5,
  valuation: { valuationDate: date, grossBalance: 110, netBalance: null, incomeTax: 8.78, iof: 21.96, custodyFee: 1.5 },
});
const two = [position('p1', '2026-02-01'), position('p2', '2026-03-01')];

describe('brEntryDeletion', () => {
  it('removes one purchase and keeps the others as they were', () => {
    const result = brEntryDeletion(two, { id: 'p2', loadId: 'l1', action: 'BUY' });
    expect(result).toMatchObject({
      kind: 'update',
      loadId: 'l1',
      data: {
        referenceDate: '2026-02-01',
        interestReceived: 5,
        rows: [{ applicationId: 'p1', amount: 100, grossBalance: 110, netBalance: null, incomeTax: 8.78, iof: 21.96, custodyFee: 1.5 }],
      },
    });
  });

  it('removes the whole load with its last purchase', () => {
    expect(brEntryDeletion([two[0]], { id: 'p1', loadId: 'l1', action: 'BUY' })).toEqual({
      kind: 'remove',
      loadId: 'l1',
    });
  });

  it('clears the interest line without touching the purchases', () => {
    const result = brEntryDeletion(two, { id: 'interest-l1', loadId: 'l1', action: 'INTEREST' });
    expect(result).toMatchObject({ kind: 'update', data: { interestReceived: null } });
    expect(result?.kind === 'update' && result.data.rows).toHaveLength(2);
  });

  it('does nothing for a line that is gone', () => {
    expect(brEntryDeletion(two, { id: 'p9', loadId: 'l1', action: 'BUY' })).toBeNull();
    expect(brEntryDeletion([], { id: 'p1', loadId: 'l1', action: 'BUY' })).toBeNull();
  });
});
