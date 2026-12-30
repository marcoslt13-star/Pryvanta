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
  updateLoad: vi.fn(),
  updateBalances: vi.fn(),
  getPortfolio: vi.fn().mockResolvedValue({ titles: [], events: [] }),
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

const position = {
  id: 'p1',
  loadId: 'l1',
  assetId: 'a1',
  accountId: 'c1',
  applicationDate: '2025-01-10',
  integralisationDate: null,
  amount: 1000,
  quantity: null,
  purchaseCosts: null,
  isAggregate: false,
  interestReceived: null,
  valuation: null,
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
    api.getAll.mockResolvedValue([position]);
  });

  it('shows an uninformed balance as such, never as zero', async () => {
    await openPage();

    expect(screen.getByText('CDB Exemplo')).toBeInTheDocument();
    expect(screen.getAllByText('Not informed')).toHaveLength(2);
  });

  it('asks before undoing an opening balance', async () => {
    api.removeLoad.mockResolvedValue(undefined);
    await openPage();

    await click('Undo');
    expect(api.removeLoad).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: 'Undo' });
    await act(async () => {
      fireEvent.click(buttons[buttons.length - 1]);
    });

    expect(api.removeLoad).toHaveBeenCalledWith('l1');
    expect(screen.getByText('No purchases yet')).toBeInTheDocument();
  });

  it('reviews the load before it confirms it', async () => {
    api.preview.mockResolvedValue({
      rows: [],
      totals: { count: 1, amount: null, grossBalance: null, netBalance: null },
      likelyDuplicates: [0],
    });
    api.confirm.mockResolvedValue([position]);
    await openPage();

    await click('Opening balance');
    await select('Security', 'a1');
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

  it('edits a load in place, starting from what was saved', async () => {
    api.preview.mockResolvedValue({
      rows: [],
      totals: { count: 1, amount: 1000, grossBalance: null, netBalance: null },
      likelyDuplicates: [],
    });
    api.updateLoad.mockResolvedValue([position]);
    await openPage();

    await click('Edit');
    expect(screen.getByLabelText('Security')).toHaveValue('a1');
    await click('Review');
    await click('Confirm');

    expect(api.confirm).not.toHaveBeenCalled();
    expect(api.updateLoad).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({
        replacesLoadId: 'l1',
        rows: [expect.objectContaining({ applicationId: 'p1', amount: 1000 })],
      }),
    );
  });
});
