import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '@/test/render';
import { usePreferencesStore } from '@/store/preferencesStore';
import BrPositionsPage from './page';

const api = vi.hoisted(() => ({
  getAll: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
  removeLoad: vi.fn(),
  updateBalances: vi.fn(),
  getPortfolio: vi.fn(),
  previewEvent: vi.fn(),
  confirmEvent: vi.fn(),
  reverseEvent: vi.fn(),
}));
vi.mock('@/lib/br-positions', () => ({ brPositionsApi: api }));
vi.mock('@/lib/br-assets', () => ({
  brAssetsApi: {
    getAll: vi.fn().mockResolvedValue([
      { id: 'a1', name: 'CDB Exemplo', product: 'CDB', currencyCode: 'BRL' },
    ]),
  },
}));
vi.mock('@/lib/accounts', () => ({
  accountsApi: {
    getAll: vi.fn().mockResolvedValue([
      {
        id: 'c1',
        name: 'Corretora',
        accountType: 'INVESTMENT',
        accountSubType: 'INVESTMENT_BROKERAGE',
        currencyCode: 'BRL',
        isClosed: false,
      },
    ]),
  },
}));
vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => children,
}));

const portfolio = {
  titles: [
    {
      assetId: 'a1',
      accountId: 'c1',
      lots: [
        {
          id: 'p1',
          loadId: 'l1',
          applicationDate: '2025-01-10',
          cost: 1000,
          principal: 1000,
          quantity: null,
          closed: false,
          grossBalance: null,
          netBalance: null,
          balanceDate: null,
          stale: false,
        },
      ],
      summary: {
        invested: 1000,
        principal: 1000,
        netBalance: null,
        grossBalance: null,
        received: 0,
        taxes: 0,
        fees: 0,
        onRedemption: null,
        grossProfit: null,
        netProfit: null,
        totalPercent: null,
        yearlyPercent: null,
        missing: 'netBalance',
      },
    },
  ],
  events: [],
  totals: {
    invested: null,
    grossProfit: null,
    netProfit: null,
    knownNetProfit: 0,
    totalPercent: null,
    yearlyPercent: null,
    taxesAndFees: null,
    incompleteTitles: 1,
  },
};

async function openPage() {
  await act(async () => {
    render(<BrPositionsPage />);
  });
}

const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

const select = async (label: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
};

describe('BrPositionsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePreferencesStore.setState({
      preferences: { brazilMarketEnabled: true } as never,
      isLoaded: true,
    });
    api.getPortfolio.mockResolvedValue(portfolio);
  });

  it('says what is missing instead of a profit of zero', async () => {
    await openPage();

    expect(screen.getByText('CDB Exemplo')).toBeInTheDocument();
    expect(screen.getByText('Net balance missing')).toBeInTheDocument();
    expect(screen.getByText('Net profit, leaving out 1 incomplete title')).toBeInTheDocument();
  });

  it('offers the new transaction beside the tabs', async () => {
    await openPage();

    expect(screen.getByRole('tab', { name: 'Transactions' })).toBeInTheDocument();
    await click('+ New Investment Transaction');

    expect(screen.getByLabelText('Transaction type')).toBeInTheDocument();
  });

  it('previews a movement before it can be created', async () => {
    api.previewEvent.mockResolvedValue({
      before: { principal: 1000, quantity: null, received: 0 },
      after: { principal: 0, quantity: null, received: 1200 },
      cash: 1200,
      principalBack: 1000,
      profit: 200,
      closes: 1,
      duplicate: false,
    });
    api.confirmEvent.mockResolvedValue(portfolio);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openPage();
    await click('+ New Investment Transaction');
    await select('Security', 'a1');
    const create = screen.getByRole('button', { name: 'Create Transaction' });
    expect(create).toBeDisabled();

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Gross amount'), { target: { value: '1200' } });
      fireEvent.blur(screen.getByLabelText('Gross amount'));
      await vi.advanceTimersByTimeAsync(500);
    });
    vi.useRealTimers();

    expect(screen.getByText('This closes 1 purchase')).toBeInTheDocument();
    expect(api.confirmEvent).not.toHaveBeenCalled();
    await click('Create Transaction');

    expect(api.confirmEvent).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: 'a1', accountId: 'c1', eventType: 'REDEMPTION' }),
      expect.any(String),
    );
  });

  it('reviews the opening load before it confirms it', async () => {
    api.preview.mockResolvedValue({
      rows: [],
      totals: { count: 1, amount: null, grossBalance: null, netBalance: null },
      likelyDuplicates: [0],
    });
    api.confirm.mockResolvedValue([]);
    await openPage();

    await click('Enter what I already have');
    await click('CDB Exemplo');
    await click('One line per purchase');
    await select('Brokerage account', 'c1');
    await click('Review');

    expect(api.confirm).not.toHaveBeenCalled();
    expect(screen.getByText('1 purchase looks like one already registered')).toBeInTheDocument();
    await click('Confirm');

    expect(api.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: 'a1', accountId: 'c1', interestReceived: null }),
      expect.any(String),
    );
  });
});
