import { describe, expect, it, vi } from 'vitest';
import { render } from '@/test/render';
import { fireEvent, screen } from '@testing-library/react';
import { InvestmentTransactionList } from './InvestmentTransactionList';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/investments',
  useSearchParams: () => new URLSearchParams(),
}));

const TITLES = {
  failed: false,
  entries: [
    {
      id: 'p1',
      date: '2026-12-29',
      accountId: 'c1',
      action: 'BUY',
      name: 'FUND DI',
      currencyCode: 'BRL',
      quantity: 10,
      price: 5,
      charges: null,
      total: 50,
      product: null,
      opening: true,
      loadId: 'l1',
    },
  ],
} as never;

describe('InvestmentTransactionList with Brazilian titles', () => {
  it('lists a title in the same table as the other transactions', () => {
    render(
      <InvestmentTransactionList
        transactions={[]}
        accounts={[{ id: 'c1', name: 'Broker' } as never]}
        isLoading={false}
        onEdit={vi.fn()}
        titles={TITLES}
      />,
    );

    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.getByText('FUND DI')).toBeInTheDocument();
    expect(screen.getByText('opening balance')).toBeInTheDocument();
    expect(screen.queryByText('No investment transactions.')).not.toBeInTheDocument();
  });

  it('offers Edit and Delete on a title line, and asks before deleting', () => {
    render(
      <InvestmentTransactionList
        transactions={[]}
        accounts={[]}
        isLoading={false}
        onEdit={vi.fn()}
        titles={TITLES}
      />,
    );

    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete entry')).toBeInTheDocument();
  });
});
