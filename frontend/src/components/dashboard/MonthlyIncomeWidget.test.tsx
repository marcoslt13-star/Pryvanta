import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/render';
import userEvent from '@testing-library/user-event';
import { MonthlyIncomeWidget } from './MonthlyIncomeWidget';
import { builtInReportsApi } from '@/lib/built-in-reports';
import { brPositionsApi } from '@/lib/br-positions';
import { categoriesApi } from '@/lib/categories';
import { usePreferencesStore } from '@/store/preferencesStore';
import { financialTodayYmd } from '@/lib/financial-today';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import type { UserPreferences } from '@/types/auth';

vi.mock('@/lib/built-in-reports', () => ({ builtInReportsApi: { getIncomeBySource: vi.fn() } }));
vi.mock('@/lib/categories', () => ({ categoriesApi: { getAll: vi.fn() } }));
vi.mock('@/lib/br-positions', () => ({ brPositionsApi: { getMonthlyIncome: vi.fn() } }));

const line = (over: object) => ({
  assetId: 'a',
  accountId: 'b',
  name: 'CDB Banco A',
  currencyCode: 'BRL',
  basis: 'FORECAST',
  amount: 360.3,
  base: 50000,
  percent: 0.0072,
  missing: null,
  from: null,
  to: null,
  ...over,
});

describe('MonthlyIncomeWidget', () => {
  beforeEach(() => {
    vi.mocked(categoriesApi.getAll).mockResolvedValue([
      { id: 'loc', name: 'Rentals', parentId: null, categoryType: 'income' },
      { id: 'rent', name: 'Rent', parentId: 'loc', categoryType: 'income' },
      { id: 'condo', name: 'Condo refund', parentId: 'loc', categoryType: 'income' },
      { id: 'fee', name: 'Fee', parentId: null, categoryType: 'expense' },
    ] as never);
    usePreferencesStore.setState({
      preferences: { brazilMarketEnabled: true, defaultCurrency: 'BRL' } as UserPreferences,
    });
    vi.mocked(builtInReportsApi.getIncomeBySource).mockResolvedValue({
      data: [],
      totalIncome: 0,
      knownIncome: 0,
      currency: 'BRL',
    } as never);
  });

  it('names the title left out of the total and why', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([
      line({}),
      line({ assetId: 'f', name: 'Fundo X', amount: null, percent: null, missing: 'rate' }),
    ] as never);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[]} />);

    expect(await screen.findByText('Fundo X: no contracted rate')).toBeInTheDocument();
    expect(screen.getByText('forecast')).toBeInTheDocument();
  });

  it('says the month is empty when there is no income', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([]);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[]} />);

    expect(await screen.findByText('No income this month.')).toBeInTheDocument();
  });

  it('counts an income still scheduled for this month', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([]);
    usePreferencesStore.setState({
      preferences: {
        defaultCurrency: 'BRL',
        dashboardWidgetConfig: { 'monthly-income': { view: 'legend' } },
      } as unknown as UserPreferences,
    });
    const salary = {
      id: 's',
      name: 'Salario',
      isActive: true,
      isTransfer: false,
      isInvestment: false,
      amount: 8000,
      currencyCode: 'BRL',
      frequency: 'MONTHLY',
      nextDueDate: financialTodayYmd(undefined),
    } as unknown as ScheduledTransaction;

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[salary]} />);

    expect(await screen.findByText('Salario')).toBeInTheDocument();
  });

  const splitRent = {
    id: 'r',
    name: 'Tenant',
    isActive: true,
    isTransfer: false,
    isInvestment: false,
    isSplit: true,
    amount: 7000,
    currencyCode: 'BRL',
    frequency: 'MONTHLY',
    nextDueDate: financialTodayYmd(undefined),
    splits: [
      { categoryId: 'rent', transferAccountId: null, amount: 6000 },
      { categoryId: 'condo', transferAccountId: null, amount: 1500 },
      { categoryId: 'fee', transferAccountId: null, amount: -500 },
    ],
  } as unknown as ScheduledTransaction;

  const legend = (excludedSources: string[]) =>
    usePreferencesStore.setState({
      preferences: {
        defaultCurrency: 'BRL',
        dashboardWidgetConfig: { 'monthly-income': { view: 'legend', excludedSources } },
      } as unknown as UserPreferences,
    });

  it('breaks a scheduled split into its income lines', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([]);
    legend([]);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[splitRent]} />);

    expect(await screen.findByText('Rentals: Rent')).toBeInTheDocument();
    expect(screen.getByText('Rentals: Condo refund')).toBeInTheDocument();
    expect(screen.queryByText('Fee')).not.toBeInTheDocument();
    expect(screen.queryByText('Tenant')).not.toBeInTheDocument();
  });

  it('says all sources are shown when none is excluded', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([]);
    legend([]);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[splitRent]} />);
    await screen.findByText('Rentals: Rent');
    await userEvent.click(screen.getByRole('button', { name: /settings|configure/i }));

    expect(screen.getByText('All sources')).toBeInTheDocument();
  });

  it('leaves an excluded source out of the chart', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([]);
    legend(['condo']);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[splitRent]} />);

    expect(await screen.findByText('Rentals: Rent')).toBeInTheDocument();
    expect(screen.queryByText('Rentals: Condo refund')).not.toBeInTheDocument();
  });

  it('lists the titles by type and joins the other income into one line', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([
      line({ assetId: 't', name: 'Tesouro Selic', product: 'TESOURO_DIRETO', amount: 900 }),
      line({ assetId: 'c', name: 'CDB Small', product: 'CDB', amount: 100 }),
      line({ assetId: 'd', name: 'CDB Big', product: 'CDB', amount: 200 }),
    ] as never);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[splitRent]} />);

    expect(await screen.findByText('Other income')).toBeInTheDocument();
    const names = screen.getAllByRole('listitem').map((item) => item.textContent ?? '');
    expect(names.map((text) => text.replace(/R\$.*$/, ''))).toEqual([
      'CDB Big',
      'CDB Small',
      'Tesouro Selic',
    ]);
    expect(screen.queryByText('Rentals: Rent')).not.toBeInTheDocument();
  });

  it('joins a title held twice into one line with the yield of both', async () => {
    vi.mocked(brPositionsApi.getMonthlyIncome).mockResolvedValue([
      line({ accountId: 'x', name: 'Selic 2031', product: 'TESOURO_DIRETO', amount: 90, base: 10000 }),
      line({ accountId: 'y', name: 'Selic 2031', product: 'TESOURO_DIRETO', amount: 30, base: 5000 }),
    ] as never);

    render(<MonthlyIncomeWidget isLoading={false} scheduledTransactions={[]} />);

    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toMatch(/Selic 2031.*120.*0[.,]80%.*100%/);
  });
});
