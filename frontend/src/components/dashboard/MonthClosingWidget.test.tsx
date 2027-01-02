import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@/test/render';
import { MonthClosingWidget } from './MonthClosingWidget';
import { budgetsApi } from '@/lib/budgets';
import type { MonthClosing } from '@/types/budget';

vi.mock('@/lib/budgets', () => ({ budgetsApi: { getMonthClosing: vi.fn() } }));

const closing = (over: Partial<MonthClosing> = {}): MonthClosing => ({
  month: '2027-01',
  today: '2027-01-12',
  daysInMonth: 31,
  currency: 'BRL',
  income: { total: 1000, known: 1000, received: 1000, expected: 0 },
  expense: { total: 1100, known: 1100, paid: 600, pending: 500, overdue: 200 },
  result: -100,
  runOutDay: 25,
  timeline: [
    { day: 8, total: 600 },
    { day: 25, total: 1100 },
  ],
  categories: [
    {
      key: 'fun',
      categoryId: 'fun',
      name: 'Leisure',
      paid: 180,
      pending: 0,
      total: 180,
      knownTotal: 180,
      limit: 100,
      limitKind: 'budget',
    },
  ],
  budgetLimitTotal: 1200,
  missing: { schedules: [], currencies: [] },
  ...over,
});

describe('MonthClosingWidget', () => {
  beforeEach(() => {
    vi.mocked(budgetsApi.getMonthClosing).mockReset();
  });

  it('says how much is short, when the money runs out and which category is over', async () => {
    vi.mocked(budgetsApi.getMonthClosing).mockResolvedValue(closing());

    render(<MonthClosingWidget isLoading={false} />);

    expect(await screen.findByText('You will be short')).toBeInTheDocument();
    expect(screen.getByText('Your money runs out on day 25')).toBeInTheDocument();
    expect(screen.getByText(/of overdue bills/)).toBeInTheDocument();
    expect(screen.getByText('Above the limit: Leisure')).toBeInTheDocument();
    expect(screen.getByText(/more than this month's income/)).toBeInTheDocument();
    expect(screen.getByText('Day 12 · 19 days left')).toBeInTheDocument();
  });

  it('gives no result while a bill has no amount', async () => {
    vi.mocked(budgetsApi.getMonthClosing).mockResolvedValue(
      closing({
        result: null,
        runOutDay: null,
        expense: { total: null, known: 600, paid: 600, pending: null, overdue: 0 },
        missing: { schedules: ['Power'], currencies: [] },
      }),
    );

    render(<MonthClosingWidget isLoading={false} />);

    expect(await screen.findByText('The result cannot be worked out')).toBeInTheDocument();
    expect(screen.getByText(/No amount for: Power/)).toBeInTheDocument();
    expect(screen.queryByText(/runs out/)).not.toBeInTheDocument();
  });

  it('says a failed request is one', async () => {
    vi.mocked(budgetsApi.getMonthClosing).mockRejectedValue(new Error('down'));

    render(<MonthClosingWidget isLoading={false} />);

    expect(await screen.findByText("The month's figures could not be loaded.")).toBeInTheDocument();
  });
});
