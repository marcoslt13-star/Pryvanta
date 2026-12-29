import { describe, expect, it } from 'vitest';
import { countListedTitles } from './useBrTitleEntries';

describe('countListedTitles', () => {
  const titles = { entries: [{}, {}] as never, failed: false };

  it('counts the titles listed beside the transactions, none while filtered', () => {
    expect(countListedTitles(titles, undefined)).toBe(2);
    expect(countListedTitles(titles, { search: 'x' } as never)).toBe(0);
  });
});
