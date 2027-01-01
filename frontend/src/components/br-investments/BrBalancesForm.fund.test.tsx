import { describe, expect, it, vi } from 'vitest';
import { render } from '@/test/render';
import { act, fireEvent, screen } from '@testing-library/react';
import { BrBalancesForm } from './BrBalancesForm';

const POSITIONS = [{ id: 'p1', assetId: 'a1', accountId: 'c1' }] as never;
const ASSETS = [{ id: 'a1', name: 'FUND DI', product: 'FUND', currencyCode: 'BRL' }] as never;
const TITLES = [{ assetId: 'a1', accountId: 'c1', lots: [{ id: 'p1', quantity: 10, closed: false }] }] as never;

describe('BrBalancesForm, a fund being corrected', () => {
  it('saves the statement totals on the same date', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <BrBalancesForm
        positions={POSITIONS}
        assets={ASSETS}
        titles={TITLES}
        editing={{ assetId: 'a1', accountId: 'c1', valuationDate: '2026-12-31', grossBalance: 50.01, netBalance: 48 }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save balances' }));
    });

    expect(onSave).toHaveBeenCalledWith({
      valuationDate: '2026-12-31',
      rows: [],
      funds: [{ assetId: 'a1', accountId: 'c1', quotaValue: 5.001, grossBalance: 50.01, netBalance: 48 }],
    });
  });
});
