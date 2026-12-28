import { budgetDateSql } from "../budgets/budget-card-date.sql";
import { statementDateSql } from "../common/ledger-balance.sql";

/**
 * Which date a register read compares with its window. A link into the register
 * from a figure counted by another date carries it, so the list holds the rows
 * the figure counted.
 */
export interface RegisterDateBasis {
  /** The day a row counts on in a budget (`budgetDateSql`). */
  budgetDates?: boolean;
  /** A card statement's date (`statementDateSql`). */
  statementDates?: boolean;
}

export function registerDateSql(
  basis: RegisterDateBasis,
  alias: '"transaction"' | "bf",
): string {
  if (basis.budgetDates) return budgetDateSql(alias);
  if (basis.statementDates) return statementDateSql(alias);
  return `${alias.replace(/"/g, "")}.transactionDate`;
}
