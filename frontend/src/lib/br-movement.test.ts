import { describe, expect, it } from 'vitest';
import { brMovementTypes } from './br-movement';
import { defaultCashAccount, toMovementData } from './br-movement-data';
import type { Account } from '@/types/account';
import type { BrAsset } from '@/types/br-asset';

const asset = (patch: Partial<BrAsset>) =>
  ({ id: 'a', product: 'CDB', currencyCode: 'BRL', ...patch }) as BrAsset;
const base = { assetId: 'a', accountId: 'c', tradeDate: '2026-12-30' } as const;

describe('brMovementTypes', () => {
  it('hides the redemption the contract does not admit', () => {
    expect(brMovementTypes(asset({ liquidity: 'AT_MATURITY' }), '2026-12-30')).not.toContain('REDEMPTION');
    const grace = asset({ liquidity: 'AFTER_GRACE', graceEndDate: '2027-01-01' });
    expect(brMovementTypes(grace, '2026-12-30')).not.toContain('REDEMPTION');
    expect(brMovementTypes(grace, '2027-01-01')).toContain('REDEMPTION');
  });

  it('offers interest to a CRA and come-cotas only to a fund that has it', () => {
    expect(brMovementTypes(asset({ product: 'CRA' }), '2026-12-30')).toEqual(
      expect.arrayContaining(['INTEREST', 'AMORTISATION']),
    );
    expect(brMovementTypes(asset({}), '2026-12-30')).not.toContain('INTEREST');
    expect(brMovementTypes(asset({ product: 'FUND', comeCotas: 'NOT_SUBJECT' }), '2026-12-30')).not.toContain(
      'COME_COTAS',
    );
  });
});

describe('toMovementData', () => {
  const stockFund = asset({ product: 'FUND', taxRegime: 'EQUITY', comeCotas: 'NOT_SUBJECT' });

  it('works a fund amount out from the quotas and leaves a blank tax to the server', () => {
    const data = toMovementData(
      { ...base, eventType: 'REDEMPTION' },
      stockFund,
      { quantity: 52.56004, quotaValue: 40.230231, cashAccountId: '' },
      [],
    );
    expect(data).toMatchObject({ gross: 2114.5, quantity: 52.56004 });
    expect(data?.incomeTax).toBeUndefined();
    expect(data?.cashAccountId).toBeUndefined();
  });

  it('waits for the balance left of a partial redemption by value', () => {
    const values = { gross: 100, applicationId: 'p' };
    expect(toMovementData({ ...base, eventType: 'REDEMPTION' }, asset({}), values, [])).toBeNull();
    expect(
      toMovementData({ ...base, eventType: 'REDEMPTION' }, asset({}), { ...values, redeemedAll: true }, []),
    ).toMatchObject({ redeemedAll: true, incomeTax: 0 });
  });
});

describe('defaultCashAccount', () => {
  it('takes the cash side of the brokerage account, or nothing', () => {
    const cash = [{ id: 'cash' }] as Account[];
    expect(defaultCashAccount({ linkedAccountId: 'cash' } as Account, cash)).toBe('cash');
    expect(defaultCashAccount({ linkedAccountId: null, institutionId: null } as Account, cash)).toBe('');
  });
});
