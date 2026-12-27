import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { InstallmentDeleteDialog } from './InstallmentDeleteDialog';

const row = { installmentNumber: 2, installmentCount: 5 };

describe('InstallmentDeleteDialog', () => {
  it('renders nothing while closed', () => {
    render(
      <InstallmentDeleteDialog
        transaction={null}
        onChooseOne={vi.fn()}
        onChooseAll={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers this installment or the whole purchase', () => {
    const onChooseOne = vi.fn();
    const onChooseAll = vi.fn();
    render(
      <InstallmentDeleteDialog
        transaction={row}
        onChooseOne={onChooseOne}
        onChooseAll={onChooseAll}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText(/installment 2 of 5/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /whole purchase/ }));
    expect(onChooseAll).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Only this installment' }));
    expect(onChooseOne).toHaveBeenCalledTimes(1);
  });
});
