/**
 * Which date the register compares with its window. A link from a figure
 * counted by another date carries it, so the list holds the rows the figure
 * counted: `budget` is the day a row counts on in a budget, `statement` a
 * card's statement date.
 */
export type DateBasis = 'budget' | 'statement';

/** The basis as the server names it; none for the row's own date. */
export function dateBasisParams(basis: DateBasis | undefined): {
  budgetDates?: true;
  statementDates?: true;
} {
  if (basis === 'budget') return { budgetDates: true };
  if (basis === 'statement') return { statementDates: true };
  return {};
}

export function dateBasisFromLink(params: Pick<URLSearchParams, 'get'>): DateBasis | undefined {
  if (params.get('budgetDates') === 'true') return 'budget';
  return params.get('statementDates') === 'true' ? 'statement' : undefined;
}
