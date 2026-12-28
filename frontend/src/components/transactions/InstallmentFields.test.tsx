import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { InstallmentFields } from './InstallmentFields';
import type { InstallmentPlan } from '@/hooks/useInstallmentPlan';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({
      ...numberFormatMockDefaults(),
      formatCurrency: (a: number) => `$${a.toFixed(2)}`,
    }),
  };
});

const rows = [
  { number: 1, date: '2026-11-14', amount: -400 },
  { number: 2, date: '2026-12-14', amount: -400 },
  { number: 3, date: '2027-01-14', amount: -400 },
];

const plan = (patch: Partial<InstallmentPlan> = {}): InstallmentPlan => ({
  status: 'ready',
  preview: { installments: rows },
  rows,
  setRowDate: vi.fn(),
  setRowAmount: vi.fn(),
  sum: -1200,
  difference: 0,
  confirmable: true,
  retry: vi.fn(),
  ...patch,
});

const idle = () => plan({ status: 'idle', rows: null, preview: null });
const region = () => screen.queryByRole('region', { name: 'Installments' });

const renderFields = (props: Partial<Parameters<typeof InstallmentFields>[0]> = {}) =>
  render(
    <InstallmentFields
      state="enabled"
      accountId="cc"
      currencyCode="USD"
      amount={-1200}
      count={3}
      onCountChange={vi.fn()}
      plan={plan()}
      intervalDays={null}
      firstChargeDate=""
      onFirstChargeDateChange={vi.fn()}
      purchaseDate="2026-10-10"
      {...props}
    />,
  );

describe('InstallmentFields', () => {
  it('shows the count alone at 1, a single purchase', () => {
    renderFields({ count: 1, amount: undefined, plan: idle() });
    expect(screen.getByLabelText('Number of installments')).toHaveValue('1');
    expect(region()).not.toBeInTheDocument();
    expect(screen.queryByLabelText('First charge')).not.toBeInTheDocument();
  });

  it('on an amount that is not an expense, says so and shows no plan', () => {
    renderFields({ amount: 1200 });
    expect(screen.getByRole('status')).toHaveTextContent(/Installments are for a purchase/);
    expect(region()).not.toBeInTheDocument();
  });

  it('in a foreign currency, shows no field and says why', () => {
    renderFields({ state: 'foreign', currencyCode: 'BRL' });
    expect(screen.queryByLabelText('Number of installments')).not.toBeInTheDocument();
    expect(screen.getByText(/card's own currency, not BRL/)).toBeInTheDocument();
  });

  it('disables the field on a card without its statement days, with a link to set them', () => {
    renderFields({ state: 'disabled' });
    expect(screen.getByLabelText('Number of installments')).toBeDisabled();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/accounts/cc');
    expect(region()).not.toBeInTheDocument();
  });

  it('shows an editable list seeded from the preview and its sum', () => {
    renderFields();
    expect(region()).toBeInTheDocument();
    expect(screen.getByLabelText('Date of installment 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount of installment 3')).toBeInTheDocument();
    expect(screen.getByText('Sum of installments: $-1200.00')).toBeInTheDocument();
  });

  it('shows how far the sum is from the total', () => {
    renderFields({ plan: plan({ sum: -1150, difference: 50, confirmable: false }) });
    expect(
      screen.getByText('Sum of installments: $-1150.00, $50.00 away from the total.'),
    ).toBeInTheDocument();
  });

  it('asks for the first charge date on a card that charges every N days', () => {
    renderFields({ intervalDays: 30 });
    expect(screen.getByText('This card charges every 30 days.')).toBeInTheDocument();
    expect(screen.getByLabelText('First charge')).toHaveValue('10/10/2026');
  });

  it('shows a failed preview as a failed request with a retry', () => {
    const retry = vi.fn();
    renderFields({
      plan: plan({ status: 'error', rows: null, preview: null, sum: null, difference: null, retry }),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('The installments could not be calculated.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('says the plan is loading', () => {
    renderFields({ plan: plan({ status: 'loading', rows: null, preview: null }) });
    expect(screen.getByRole('status')).toHaveTextContent('Calculating installments');
  });
});
