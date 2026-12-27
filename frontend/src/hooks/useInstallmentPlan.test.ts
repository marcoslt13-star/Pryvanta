import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@/test/render';
import { useInstallmentPlan, type InstallmentPlanInput } from './useInstallmentPlan';

const mockPreview = vi.fn();
vi.mock('@/lib/installments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/installments')>()),
  installmentsApi: { preview: (...args: unknown[]) => mockPreview(...args) },
}));

const plan = (amounts: number[]) => ({
  installments: amounts.map((amount, i) => ({
    number: i + 1,
    date: `2026-${String(11 + i).padStart(2, '0')}-14`,
    amount,
  })),
});

const input = (patch: Partial<InstallmentPlanInput> = {}): InstallmentPlanInput => ({
  active: true,
  accountId: 'cc',
  purchaseDate: '2026-10-10',
  amount: -1200,
  count: 3,
  currencyCode: 'USD',
  ...patch,
});

describe('useInstallmentPlan', () => {
  beforeEach(() => {
    mockPreview.mockReset();
  });

  it('asks for nothing while inactive or at a count of 1', async () => {
    const { result, rerender } = renderHook((p: InstallmentPlanInput) => useInstallmentPlan(p), {
      initialProps: input({ active: false }),
    });
    expect(result.current.status).toBe('idle');
    rerender(input({ count: 1 }));
    expect(result.current.status).toBe('idle');
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(mockPreview).not.toHaveBeenCalled();
  });

  it('sends the first charge date of an interval card only when one is given', async () => {
    mockPreview.mockResolvedValue(plan([-600, -600]));
    const { result } = renderHook(() =>
      useInstallmentPlan(input({ count: 2, firstChargeDate: '2026-10-12' })),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockPreview).toHaveBeenCalledWith(
      expect.objectContaining({ firstChargeDate: '2026-10-12' }),
    );
  });

  it('seeds the list from the preview, and confirms only when it sums to the total', async () => {
    mockPreview.mockResolvedValue(plan([-400, -400, -400]));
    const { result } = renderHook(() => useInstallmentPlan(input()));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockPreview).toHaveBeenCalledWith({
      accountId: 'cc',
      purchaseDate: '2026-10-10',
      amount: -1200,
      count: 3,
    });
    expect(result.current.rows?.map((r) => r.amount)).toEqual([-400, -400, -400]);
    expect(result.current).toMatchObject({ sum: -1200, difference: 0, confirmable: true });

    act(() => result.current.setRowAmount(2, -350));
    expect(result.current).toMatchObject({ sum: -1150, difference: 50, confirmable: false });

    act(() => result.current.setRowAmount(1, -450));
    expect(result.current).toMatchObject({ sum: -1200, difference: 0, confirmable: true });

    act(() => result.current.setRowAmount(0, undefined));
    expect(result.current).toMatchObject({ sum: null, confirmable: false });
  });

  it('refuses a list with an undated row', async () => {
    mockPreview.mockResolvedValue(plan([-600, -600]));
    const { result } = renderHook(() => useInstallmentPlan(input({ count: 2 })));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.setRowDate(1, ''));
    expect(result.current.confirmable).toBe(false);
  });

  it('re-seeds the list when the request changes, and never shows the earlier answer for it', async () => {
    mockPreview.mockResolvedValueOnce(plan([-400, -400, -400]));
    const { result, rerender } = renderHook((p: InstallmentPlanInput) => useInstallmentPlan(p), {
      initialProps: input(),
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.setRowAmount(0, -500));

    let release!: (value: unknown) => void;
    mockPreview.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    rerender(input({ count: 4 }));
    expect(result.current.status).toBe('loading');
    expect(result.current.rows).toBeNull();
    await waitFor(() => expect(mockPreview).toHaveBeenCalledTimes(2));
    await act(async () => release(plan([-300, -300, -300, -300])));
    expect(result.current.status).toBe('ready');
    expect(result.current.rows?.map((r) => r.amount)).toEqual([-300, -300, -300, -300]);
  });

  it('reports a failed preview as a failed request, never an empty plan, and retries it', async () => {
    mockPreview.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useInstallmentPlan(input()));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.rows).toBeNull();
    expect(result.current.confirmable).toBe(false);

    mockPreview.mockResolvedValueOnce(plan([-400, -400, -400]));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockPreview).toHaveBeenCalledTimes(2);
  });
});
