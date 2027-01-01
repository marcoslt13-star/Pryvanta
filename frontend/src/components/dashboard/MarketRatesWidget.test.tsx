import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/render';
import { MarketRatesWidget } from './MarketRatesWidget';

const getMarketRates = vi.fn();
vi.mock('@/lib/br-positions', () => ({
  brPositionsApi: { getMarketRates: () => getMarketRates() },
}));

describe('MarketRatesWidget', () => {
  beforeEach(() => {
    getMarketRates.mockReset();
  });

  it('shows each figure it has, and says which one is unavailable', async () => {
    getMarketRates.mockResolvedValue({
      eur: { value: 6.25, date: '2026-12-31' },
      usd: { value: 5.4, date: '2026-12-31' },
      cdi: { value: 11, date: '2026-12-31' },
      selic: { value: 11.15, date: '2026-12-31' },
      ipca: null,
    });

    render(<MarketRatesWidget />);

    expect(await screen.findByText(/11[.,]15\s*%/)).toBeInTheDocument();
    expect(screen.getByText(/6[.,]25/)).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('says the request failed instead of showing empty figures', async () => {
    getMarketRates.mockRejectedValue(new Error('offline'));

    render(<MarketRatesWidget />);

    expect(await screen.findByText('Could not load the rates.')).toBeInTheDocument();
  });
});
