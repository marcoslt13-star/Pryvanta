import { describe, expect, it } from 'vitest';
import { brTitleSlots } from './br-title-slots';

const entry = (id: string, date: string) => ({ id, date }) as never;
const ids = (slots: { id: string }[][]) => slots.map((slot) => slot.map((e) => e.id));

describe('brTitleSlots', () => {
  const entries = [entry('old', '2025-01-01'), entry('new', '2026-12-29')];

  it('places each entry by date among the rows of a single page', () => {
    const slots = brTitleSlots(entries, ['2026-12-28', '2026-01-01'], { page: 1, lastPage: 1, order: 'desc' });

    expect(ids(slots)).toEqual([['new'], [], ['old']]);
  });

  it('leaves to another page what falls outside this one', () => {
    const first = brTitleSlots(entries, ['2026-12-28'], { page: 1, lastPage: 2, order: 'desc' });
    const last = brTitleSlots(entries, ['2026-12-28'], { page: 2, lastPage: 2, order: 'desc' });

    expect(ids(first)).toEqual([['new'], []]);
    expect(ids(last)).toEqual([[], ['old']]);
  });

  it('lists them after the rows under another sort', () => {
    const slots = brTitleSlots(entries, ['2026-12-28'], { page: 1, lastPage: 1, order: null });

    expect(ids(slots)).toEqual([[], ['old', 'new']]);
  });
});
