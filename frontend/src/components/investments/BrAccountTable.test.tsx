import { describe, expect, it, vi } from 'vitest';
import { render } from '@/test/render';
import { screen } from '@testing-library/react';
import { GroupedHoldingsList } from './GroupedHoldingsList';

const title = (over: object) => ({
  assetId: 'a1',
  name: 'CDB',
  gross: 1200,
  net: 1160,
  principal: 1000,
  balanceDate: '2026-06-30',
  rateForm: null,
  contractedRate: null,
  maturityDate: null,
  since: '2025-01-10',
  invested: 1000,
  received: 50,
  netProfit: 210,
  totalPercent: 0.21,
  yearlyPercent: 0.14,
  ...over,
});

const account = {
  accountId: 'c1',
  accountName: 'Broker',
  currencyCode: 'BRL',
  cashAccountId: null,
  cashBalance: 0,
  holdings: [],
  brTitles: [
    title({}),
    title({
      assetId: 'a2',
      name: 'Fund',
      net: null,
      invested: 500,
      received: 0,
      netProfit: null,
      totalPercent: null,
      yearlyPercent: null,
    }),
  ],
  totalCostBasis: 2000,
  totalMarketValue: 2400,
  totalGainLoss: 400,
  totalGainLossPercent: 20,
} as never;

describe('GroupedHoldingsList with Brazilian titles', () => {
  const draw = () =>
    render(
      <GroupedHoldingsList
        holdingsByAccount={[account]}
        isLoading={false}
        totalPortfolioValue={2400}
        onSecurityClick={vi.fn()}
        onCashClick={vi.fn()}
      />,
    );

  it('lists the titles in the account, with net value, net gain and yearly rate', () => {
    draw();

    expect(screen.getByRole('link', { name: 'CDB' })).toHaveAttribute('href', '/br-investments/positions');
    expect(screen.getByText('2 positions')).toBeInTheDocument();
    expect(screen.getAllByText('Net Value').length).toBeGreaterThan(0);
    expect(screen.getAllByText('% Per Year').length).toBeGreaterThan(0);
    expect(screen.queryByText('Shares')).not.toBeInTheDocument();
  });

  it('puts the yearly rate first and keeps the shared columns in the stock order', () => {
    draw();

    const header = screen.getAllByRole('row')[1];
    expect([...header.children].map((th) => th.textContent?.replace(/[↕↑↓]/, '').trim())).toEqual([
      'Symbol',
      '% Per Year',
      '',
      'Net Value',
      'Cost Basis',
      'Mkt Value',
      'Gain/Loss',
      '% Port',
    ]);
  });

  it('says what is missing instead of counting it as zero', () => {
    draw();

    expect(screen.getByText('Not informed')).toBeInTheDocument();
    expect(screen.getByText('Incomplete')).toBeInTheDocument();
    expect(screen.getAllByText('without Fund').length).toBeGreaterThanOrEqual(3);
  });
});
