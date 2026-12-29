import type { BrTitleEntry } from '@/lib/br-title-entries';

/**
 * Where each title entry falls among a register page's rows: `slots[i]` is
 * drawn before row `i`, `slots[rows.length]` after the last. A date-sorted
 * page takes the entries of its own date window; under any other sort they
 * follow the last page's rows.
 */
export function brTitleSlots(
  entries: readonly BrTitleEntry[],
  dates: readonly string[],
  { page, lastPage, order }: { page: number; lastPage: number; order: 'asc' | 'desc' | null },
): BrTitleEntry[][] {
  const slots: BrTitleEntry[][] = Array.from({ length: dates.length + 1 }, () => []);
  if (order === null) {
    if (page >= lastPage) slots[dates.length] = [...entries];
    return slots;
  }
  const sign = order === 'asc' ? 1 : -1;
  /** Negative when `a` is listed above `b`. */
  const compare = (a: string, b: string) => sign * a.localeCompare(b);
  const sorted = [...entries].sort((a, b) => compare(a.date ?? '', b.date ?? ''));
  for (const entry of sorted) {
    const date = entry.date ?? '';
    const index = dates.findIndex((row) => compare(date, row) <= 0);
    const at = index === -1 ? dates.length : index;
    // Above the first row it belongs to an earlier page, below the last to a later one.
    if (at === 0 && page > 1 && dates.length > 0 && compare(date, dates[0]) < 0) continue;
    if (at === dates.length && page < lastPage) continue;
    slots[at].push(entry);
  }
  return slots;
}
