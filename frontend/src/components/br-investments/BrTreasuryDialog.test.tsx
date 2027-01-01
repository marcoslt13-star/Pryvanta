import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import { BrTreasuryDialog } from './BrTreasuryDialog';

const previewTreasury = vi.fn();
const applyTreasury = vi.fn();

vi.mock('@/lib/br-positions', () => ({
  brPositionsApi: {
    previewTreasury: () => previewTreasury(),
    applyTreasury: (date: string) => applyTreasury(date),
  },
}));

const row = {
  applicationId: 'a1',
  accountId: 'c1',
  assetName: 'Tesouro IPCA+ 2035',
  currencyCode: 'BRL',
  applicationDate: '2025-03-10',
  quantity: 2,
  price: 2627.92,
  previousGross: 5200,
  previousDate: '2026-11-30',
  figures: { gross: 5255.84, incomeTax: 44.77, iof: 0, custodyFee: 19.01, net: 5192.06 },
  skipped: null,
};

describe('BrTreasuryDialog', () => {
  beforeEach(() => {
    previewTreasury.mockReset();
    applyTreasury.mockReset().mockResolvedValue(undefined);
  });

  it('saves the previewed price date only on confirmation', async () => {
    previewTreasury.mockResolvedValue({ priceDate: '2026-12-30', rows: [row] });
    const onSaved = vi.fn();
    render(<BrTreasuryDialog onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('Tesouro IPCA+ 2035');
    expect(applyTreasury).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Update balances' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(applyTreasury).toHaveBeenCalledWith('2026-12-30');
  });

  it('says why a purchase is left alone and offers no save', async () => {
    previewTreasury.mockResolvedValue({
      priceDate: '2026-12-30',
      rows: [{ ...row, figures: null, skipped: 'quantity' }],
    });
    render(<BrTreasuryDialog onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByText(/no quantity/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update balances' })).not.toBeInTheDocument();
  });

  it('asks again when a request times out', async () => {
    previewTreasury
      .mockRejectedValueOnce(Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }))
      .mockResolvedValue({ priceDate: '2026-12-30', rows: [row] });
    render(<BrTreasuryDialog onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByText('Tesouro IPCA+ 2035', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the failure instead of an empty list', async () => {
    previewTreasury.mockRejectedValue(new Error('offline'));
    render(<BrTreasuryDialog onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
