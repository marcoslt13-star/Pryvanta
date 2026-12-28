import { describe, expect, it } from 'vitest';
import { dateBasisFromLink, dateBasisParams } from './date-basis';
import { bulkSelectionFilters } from './bulk-selection-filters';

describe('date basis', () => {
  it('reads the basis a link carries and names it as the server does', () => {
    for (const [query, basis] of [
      ['budgetDates=true', 'budget'],
      ['statementDates=true', 'statement'],
      ['', undefined],
    ] as const) {
      const read = dateBasisFromLink(new URLSearchParams(query));
      expect(read).toBe(basis);
      expect(dateBasisParams(read)).toEqual(Object.fromEntries(new URLSearchParams(query).keys().map((k) => [k, true])));
    }
  });

  it('keeps the basis on a select-all, so it reaches the rows the list showed', () => {
    expect(bulkSelectionFilters({ dateBasis: 'budget' }, '2026-11-01', '2026-11-30')).toEqual({
      budgetDates: true,
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });
  });
});
