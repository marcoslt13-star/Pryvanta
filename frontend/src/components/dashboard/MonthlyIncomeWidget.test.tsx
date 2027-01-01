import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/render';
import { MonthlyIncomeWidget } from './MonthlyIncomeWidget';
import { builtInReportsApi } from '@/lib/built-in-reports';
import { brPositionsApi } from '@/lib/br-positions';
import { usePreferencesStore } from '@/store/preferencesStore';
import { financialTodayYmd } from '@/lib/financial-today';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import type { UserPreferences } from '@/types/auth';

vi.mock('@/lib/built-in-reports', () => ({ builtInReportsApi: { getIncomeBySource: vi.fn() } }));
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
});
