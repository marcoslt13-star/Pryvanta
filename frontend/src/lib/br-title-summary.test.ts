import { describe, it, expect } from 'vitest';
import type { BrAsset } from '@/types/br-asset';
import type { BrPortfolioTitle } from '@/types/br-position';
import { brTitleSummaries } from './br-title-summary';

const asset = (id: string, maturityDate: string | null = null) =>
  ({ id, name: id, product: 'CDB', currencyCode: 'BRL', maturityDate }) as BrAsset;
const title = (
  assetId: string,
  grossBalance: number | null,
  lots: { id: 'lot', quantity: number | null; closed: boolean }[],
  accountId = 'a1',
): BrPortfolioTitle => ({ assetId, accountId, lots, summary: { grossBalance } });
const one = (assets: BrAsset[], titles: BrPortfolioTitle[] | null) =>
  brTitleSummaries(assets, titles, '2026-06-15')[0];

describe('brTitleSummaries', () => {
  it('adds a title held in two accounts', () => {
    const row = one(
      [asset('x')],
      [
        title('x', 100.1, [{ id: 'lot', quantity: 1.5, closed: false }]),
        title('x', 200.2, [{ id: 'lot', quantity: 2, closed: false }], 'a2'),
      ],
    );
    expect(row).toMatchObject({ value: 300.3, quantity: 3.5, isActive: true });
  });

  it('keeps a part that is unknown as unknown', () => {
    const row = one(
      [asset('x')],
      [
        title('x', 100, [{ id: 'lot', quantity: 1, closed: false }]),
        title('x', null, [{ id: 'lot', quantity: null, closed: false }], 'a2'),
      ],
    );
    expect(row).toMatchObject({ value: null, quantity: null });
  });

  it('holds zero of a title nothing was bought of', () => {
    expect(one([asset('x')], [])).toMatchObject({ value: 0, quantity: null, isActive: true });
  });

  it('is inactive once redeemed in full', () => {
    const row = one([asset('x')], [title('x', 0, [{ id: 'lot', quantity: 0, closed: true }])]);
    expect(row).toMatchObject({ value: 0, quantity: 0, isActive: false });
  });

  it('is inactive after its maturity, not on the day', () => {
    expect(one([asset('x', '2026-06-14')], []).isActive).toBe(false);
    expect(one([asset('x', '2026-06-15')], []).isActive).toBe(true);
  });

  it('knows no figure without the portfolio', () => {
    expect(one([asset('x')], null)).toMatchObject({ value: null, quantity: null });
  });
});
