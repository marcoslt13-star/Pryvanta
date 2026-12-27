import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { tr } from "../i18n/translate";

/**
 * A read by statement date (`statementDateSql`) is a card's: it names exactly
 * one account, and that account is a credit card the caller can read
 * (docs/specs/credit-card-installments.md section 7.2). Checked inside the
 * read's own transaction, before the read. An account the caller cannot see
 * is refused the same way as a missing one.
 */
export async function assertStatementDatesScope(
  m: EntityManager,
  accountIds: readonly string[] | undefined,
): Promise<void> {
  const refuse = () =>
    new BadRequestException(
      tr(
        "errors.transactions.statementDatesNeedOneCard",
        "Statement dates can only be read for exactly one credit card account",
      ),
    );
  if (!accountIds || accountIds.length !== 1) throw refuse();
  const rows: Array<{ account_type: string }> = await m.query(
    `SELECT account_type FROM accounts WHERE id = $1`,
    [accountIds[0]],
  );
  if (rows[0]?.account_type !== "CREDIT_CARD") throw refuse();
}
