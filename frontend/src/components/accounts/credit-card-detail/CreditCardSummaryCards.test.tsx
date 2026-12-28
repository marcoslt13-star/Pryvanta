import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { CreditCardSummaryCards } from './CreditCardSummaryCards';
import type { Account } from '@/types/account';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({ ...numberFormatMockDefaults(), formatCurrency: (a: number) => `$${a.toFixed(2)}` }),
  };
});
function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'cc-1',
    accountType: 'CREDIT_CARD',
    name: 'My Visa',
    currencyCode: 'CAD',
    currentBalance: -1500,
    creditLimit: 5000,
    availableCredit: 3500,
    pendingInstallmentsTotal: 0,
    interestRate: 19.99,
    ...overrides,
  } as Account;
}

describe('CreditCardSummaryCards', () => {
  it('shows balance, limit, available credit, utilization and rate', () => {
    render(<CreditCardSummaryCards account={makeAccount()} />);
    expect(screen.getByText('$1500.00')).toBeInTheDocument(); // abs balance
    expect(screen.getByText('$5000.00')).toBeInTheDocument(); // limit
    expect(screen.getByText('$3500.00')).toBeInTheDocument(); // available
    expect(screen.getByText('30.0%')).toBeInTheDocument(); // utilization
    expect(screen.getByText('19.99%')).toBeInTheDocument();
  });

  it('shows Not set for a card without a limit or rate', () => {
    render(<CreditCardSummaryCards account={makeAccount({ creditLimit: null, interestRate: null })} />);
    expect(screen.getAllByText('Not set').length).toBeGreaterThanOrEqual(2);
    // No utilization card without a limit.
    expect(screen.queryByText('Utilization')).not.toBeInTheDocument();
  });

  it('reads the server figure, which counts the installments still to come (INV-CREDIT-001)', () => {
    // Owes 1,000; 1,200 more is pending in installments: 2,800 available, 44% used.
    render(
      <CreditCardSummaryCards
        account={makeAccount({ currentBalance: -1000, availableCredit: 2800, pendingInstallmentsTotal: -1200 })}
      />,
    );
    expect(screen.getByText('$2800.00')).toBeInTheDocument();
    expect(screen.getByText('44.0%')).toBeInTheDocument();
    expect(screen.getByText('After $1200.00 in installments still to come')).toBeInTheDocument();
  });

  it('shows a negative available credit as negative, with both readings and the link to the limit', () => {
    const onEditLimit = vi.fn();
    render(
      <CreditCardSummaryCards
        account={makeAccount({ currentBalance: -4800, availableCredit: -400, pendingInstallmentsTotal: -600 })}
        onEditLimit={onEditLimit}
      />,
    );
    expect(screen.getByText('$-400.00')).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/over the limit recorded for it/);
    expect(screen.getByRole('status')).toHaveTextContent(/limit is out of date/);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the credit limit' }));
    expect(onEditLimit).toHaveBeenCalledTimes(1);
  });

  it('shows the available credit as unknown, never zero, when the response lacks it', () => {
    render(
      <CreditCardSummaryCards
        account={makeAccount({ availableCredit: undefined, pendingInstallmentsTotal: undefined })}
      />,
    );
    expect(screen.getByTestId('unknown-amount')).toBeInTheDocument();
    expect(screen.queryByText('Utilization')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
