import { describe, expect, it } from 'vitest';
import { render } from '@/test/render';
import { screen } from '@testing-library/react';
import { BrTransactionEntries } from './BrTransactionEntries';

const entry = {
  id: 'p1',
  date: '2025-06-15',
  accountId: 'c1',
  action: 'BUY' as const,
  name: 'CRA',
  currencyCode: 'BRL',
  quantity: 20,
  price: 1000,
  charges: null,
  total: 20000,
  product: null,
  opening: true,
  loadId: null,
};

describe('BrTransactionEntries', () => {
  it('lists a title entry under the register columns and links to the title', () => {
    render(
      <BrTransactionEntries
        state={{ entries: [entry], failed: false }}
        accounts={[{ id: 'c1', name: 'Broker' } as never]}
        heading={false}
      />,
    );

    expect(screen.getByRole('link', { name: 'CRA' })).toHaveAttribute('href', '/br-investments/positions');
    expect(screen.getByText('Buy')).toBeInTheDocument();
    expect(screen.getByText('Broker')).toBeInTheDocument();
  });

  it('says a read failed instead of showing nothing', () => {
    render(<BrTransactionEntries state={{ entries: [], failed: true }} accounts={[]} heading />);

    expect(screen.getByText(/Could not load/)).toBeInTheDocument();
  });
});
