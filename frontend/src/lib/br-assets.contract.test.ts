/**
 * The client's Brazilian asset lists against the server's. The server decides;
 * a list that drifts would offer a value it refuses, or hide one it takes.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as client from '@/types/br-asset';

const server = readFileSync(
  join(__dirname, '../../../backend/src/br-investments/br-asset.constants.ts'),
  'utf8',
);

describe('Brazilian asset vocabulary', () => {
  it.each(
    [
      'BR_REMUNERATION_KINDS',
      'BR_INDEXERS',
      'BR_RATE_FORMS',
      'BR_CONTRACT_RATE_FORMS',
      'BR_INTEREST_PAYMENTS',
      'BR_TITLE_KINDS',
      'BR_LIQUIDITIES',
      'BR_DAY_COUNTS',
      'BR_IPCA_REFERENCES',
      'BR_FGC_COVERAGES',
      'BR_BROKER_FEE_KINDS',
      'BR_PRINCIPAL_REPAYMENTS',
      'BR_FUND_CATEGORIES',
      'BR_FUND_STRUCTURES',
      'BR_TAX_REGIMES',
      'BR_COME_COTAS',
    ] as const,
  )('%s matches the server', (name) => {
    const match = new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\]`).exec(server);
    expect(match, name).not.toBeNull();
    expect([...client[name]]).toEqual([...match![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  });

  it('offers exactly the products the server registers', () => {
    const match = /export const BR_ENABLED_PRODUCTS = \[([\s\S]*?)\]/.exec(server);
    expect([...client.BR_PRODUCTS]).toEqual([...match![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  });
});
