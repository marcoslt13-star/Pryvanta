/**
 * The date a row counts on in a budget: the day it is paid. A purchase on a
 * credit card with a monthly statement is paid on that statement's due date; a
 * purchase on the closing day itself is on the next statement. Every other row
 * keeps its own date: an installment is already dated on its due date, and a
 * transfer moves money on the day it is written.
 *
 * Mirrors `purchaseClosingDate` and `dueDateForClosing`
 * (`transactions/installments/installment-plan.util.ts`).
 */

/** `day` in the month starting on `month`, or that month's last day. */
const dayInMonth = (month: string, day: string): string =>
  `${month} + LEAST(${day}, CAST(EXTRACT(DAY FROM ${month} + INTERVAL '1 month - 1 day') AS int)) - 1`;

const nextMonth = (month: string): string =>
  `CAST(${month} + INTERVAL '1 month' AS date)`;

export function budgetDateSql(alias: string): string {
  return `COALESCE((
    SELECT CASE WHEN due.same > closing.day THEN due.same ELSE due.next END
      FROM accounts card
     CROSS JOIN LATERAL (SELECT CAST(date_trunc('month', ${alias}.transaction_date) AS date) AS m) bought
     CROSS JOIN LATERAL (SELECT CASE
             WHEN ${alias}.transaction_date < ${dayInMonth("bought.m", "card.statement_settlement_day")} THEN bought.m
             ELSE ${nextMonth("bought.m")} END AS m) closes
     CROSS JOIN LATERAL (SELECT ${dayInMonth("closes.m", "card.statement_settlement_day")} AS day) closing
     CROSS JOIN LATERAL (SELECT ${dayInMonth("closes.m", "card.statement_due_day")} AS same,
             ${dayInMonth(nextMonth("closes.m"), "card.statement_due_day")} AS next) due
     WHERE card.id = ${alias}.account_id
       AND card.account_type = 'CREDIT_CARD'
       AND card.statement_settlement_day IS NOT NULL
       AND card.statement_due_day IS NOT NULL
       AND ${alias}.is_transfer = false
       AND ${alias}.installment_group_id IS NULL
  ), ${alias}.transaction_date)`;
}

/**
 * The columns `budgetDateSql` reads: a query that selects it beside a `SUM`
 * groups by each.
 */
export const budgetDateGroupColumns = (alias: string): string[] => [
  `${alias}.account_id`,
  `${alias}.is_transfer`,
  `${alias}.installment_group_id`,
];
