import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '@/test/render';
import { usePreferencesStore } from '@/store/preferencesStore';
import BrAssetsPage from './page';

const api = vi.hoisted(() => ({
  getAll: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('@/lib/br-assets', () => ({ brAssetsApi: api }));
vi.mock('@/lib/exchange-rates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/exchange-rates')>()),
  exchangeRatesApi: { getCurrencies: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => children,
}));

function setMarket(brazilMarketEnabled: boolean) {
  usePreferencesStore.setState({
    preferences: { brazilMarketEnabled } as never,
    isLoaded: true,
  });
}

async function openPage() {
  await act(async () => {
    render(<BrAssetsPage />);
  });
}

const change = async (label: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
};
const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

describe('BrAssetsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getAll.mockResolvedValue([]);
  });

  it('asks nothing from the server with the market off', async () => {
    setMarket(false);
    await openPage();
    expect(screen.getByText('The Brazilian market is turned off')).toBeInTheDocument();
    expect(api.getAll).not.toHaveBeenCalled();
  });

  it('does not show a failed load as an empty register', async () => {
    setMarket(true);
    api.getAll.mockRejectedValue(new Error('offline'));
    await openPage();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No securities')).not.toBeInTheDocument();
  });

  it('registers a fund with only its own fields', async () => {
    setMarket(true);
    api.create.mockImplementation(async (data) => ({ ...data, id: '1' }));
    await openPage();
    await click('+ New Security');
    await act(async () => {
      fireEvent.click(screen.getByText('Investment fund'));
    });
    await change('Fund name *', 'Fundo Z');
    await change('Fund or class CNPJ *', '11.222.333/0001-81');
    await change('Quotation (days) *', '0');
    await change('Payment after quotation (days) *', '1');
    await click('Create Security');

    expect(api.create).toHaveBeenCalledTimes(1);
    const body = api.create.mock.calls[0][0];
    expect(body).toMatchObject({ product: 'FUND', name: 'Fundo Z', taxRegime: null });
    expect(body).not.toHaveProperty('rateForm');
    expect(screen.getByText('Fundo Z')).toBeInTheDocument();
  });

  it('refuses to send an incomplete title', async () => {
    setMarket(true);
    await openPage();
    await click('+ New Security');
    await act(async () => {
      fireEvent.click(screen.getByText('CRA'));
    });
    await click('Create Security');
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
