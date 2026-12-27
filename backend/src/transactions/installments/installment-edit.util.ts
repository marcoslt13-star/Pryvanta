import { EntityManager } from "typeorm";
import {
  InstallmentSchedule,
  isInstallmentDateAllowed,
  statementDateForDueDate,
} from "./installment-plan.util";
import { installmentRefusal } from "./installment-refusal";

/**
 * What an edit of one existing row would do, as far as an installment cares
 * (docs/specs/credit-card-installments.md section 8, "Edit one installment").
 */
export interface InstallmentEditChange {
  /** The account the row would belong to; absent when the edit names none. */
  readonly accountId?: string | null;
  /** The row's new date; absent when the edit names none. */
  readonly transactionDate?: string | null;
  /** The edit gives the row split lines. */
  readonly addsSplits?: boolean;
  /** The edit turns the row into a transfer. */
  readonly convertsToTransfer?: boolean;
}

/** The row as locked by the caller: its id, account and date. */
export interface InstallmentEditRow {
  readonly id: string;
  readonly accountId: string;
  readonly transactionDate: string;
}

export interface InstallmentEditOutcome {
  /**
   * Set when the row is an installment whose date changes: its new statement,
   * null on a card that charges every N days.
   */
  readonly statementCloseDate?: string | null;
}

interface InstallmentFacts {
  readonly purchaseDate: string;
  /** The row was written without a statement: an interval card's. */
  readonly onStatement: boolean;
}

/** The installment columns of a row the caller has locked, or null. */
async function readInstallmentFacts(
  m: EntityManager,
  userId: string,
  id: string,
): Promise<InstallmentFacts | null> {
  const rows: Array<{ purchase_date: string | null; on_statement: boolean }> =
    await m.query(
      `SELECT TO_CHAR(purchase_date, 'YYYY-MM-DD') AS purchase_date,
              statement_close_date IS NOT NULL AS on_statement
         FROM transactions
        WHERE id = $1 AND user_id = $2 AND installment_group_id IS NOT NULL`,
      [id, userId],
    );
  const row = rows?.[0];
  return row?.purchase_date
    ? { purchaseDate: row.purchase_date, onStatement: row.on_statement }
    : null;
}

/** The card's closing day, read in the caller's transaction. */
async function readClosingDay(
  m: EntityManager,
  userId: string,
  accountId: string,
): Promise<number | null> {
  const rows: Array<{ day: number | null }> = await m.query(
    `SELECT statement_settlement_day AS day
       FROM accounts WHERE id = $1 AND user_id = $2`,
    [accountId, userId],
  );
  const day = rows?.[0]?.day;
  return typeof day === "number" ? day : null;
}

/**
 * The installment rule of an edit of one row, decided in the caller's
 * transaction against the row it has locked and before anything is written:
 * an installment is never moved, converted or split; a new date before what
 * its schedule allows is refused, otherwise its statement is re-derived for
 * the caller to write with the date.
 */
export async function checkInstallmentEdit(
  m: EntityManager,
  userId: string,
  row: InstallmentEditRow,
  change: InstallmentEditChange,
): Promise<InstallmentEditOutcome> {
  const structural =
    (change.accountId != null && change.accountId !== row.accountId) ||
    change.addsSplits === true ||
    change.convertsToTransfer === true;
  const newDate =
    change.transactionDate != null &&
    String(change.transactionDate).slice(0, 10) !== row.transactionDate
      ? String(change.transactionDate).slice(0, 10)
      : null;
  if (!structural && newDate === null) return {};

  const facts = await readInstallmentFacts(m, userId, row.id);
  if (facts === null) return {};
  if (structural) throw installmentRefusal("installment_structural_edit");
  if (newDate === null) return {};

  if (!facts.onStatement) {
    if (newDate < facts.purchaseDate) {
      throw installmentRefusal("installment_date_before_statement");
    }
    return { statementCloseDate: null };
  }
  const closingDay = await readClosingDay(m, userId, row.accountId);
  if (closingDay === null) {
    throw installmentRefusal("installment_statement_days_missing");
  }
  const schedule: InstallmentSchedule = {
    kind: "statement",
    closingDay,
    dueDay: null,
  };
  if (!isInstallmentDateAllowed(newDate, facts.purchaseDate, schedule)) {
    throw installmentRefusal("installment_date_before_statement");
  }
  return {
    statementCloseDate: statementDateForDueDate(newDate, closingDay),
  };
}

/** The structural refusal on a route that holds the row it read. */
export function assertNoInstallmentStructuralEdit(row: {
  readonly installmentGroupId?: string | null;
}): void {
  if (row.installmentGroupId != null) {
    throw installmentRefusal("installment_structural_edit");
  }
}
