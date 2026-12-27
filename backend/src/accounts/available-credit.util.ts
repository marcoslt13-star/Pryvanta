/**
 * Available credit (docs/specs/credit-card-installments.md, section 6,
 * INV-CREDIT-001): the limit, less what is owed today, less the installments
 * of purchases already made that are still to come.
 *
 *   pendingInstallments = SUM(amount) of the account's installment rows dated
 *                         after today, non-VOID and top-level
 *   availableCredit     = creditLimit + currentBalance + pendingInstallments
 *
 * Read live against the same `today` as the live `currentBalance` beside it,
 * so an installment coming due moves its amount from pending to the balance
 * and leaves available credit unchanged. Only installment rows count as
 * pending: an ordinary future-dated row reduces available credit on its own
 * date. Every surface reads these two figures from the server.
 */
import { EntityManager } from "typeorm";
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { roundMoney, sumMoney } from "../common/round.util";

/**
 * The signed sum of each account's installments dated after `today`, as raw
 * numbers. An account with none is absent from the map: its sum is zero.
 */
export async function loadPendingInstallmentSums(
  m: EntityManager,
  accountIds: readonly string[],
  today: string,
): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const rows: Array<{ accountId: string; pending: string }> = await m.query(
    `SELECT t.account_id as "accountId",
            COALESCE(SUM(t.amount), 0) as "pending"
       FROM transactions t
      WHERE t.account_id = ANY($1)
        AND t.installment_group_id IS NOT NULL
        AND t.transaction_date > $2
        AND ${LEDGER_MOVEMENT_PREDICATE}
      GROUP BY t.account_id`,
    [accountIds, today],
  );
  return new Map(rows.map((row) => [row.accountId, Number(row.pending)]));
}

export interface CreditFigures {
  /** The installments still to come, signed (negative for purchases); 0 when none. */
  readonly pendingInstallmentsTotal: number;
  /**
   * Signed: negative when the card is over the limit recorded for it (or that
   * limit is out of date). Null when the account has no limit: unknown, never 0.
   */
  readonly availableCredit: number | null;
}

/** The two figures of one account, at its currency's money precision. */
export function creditFiguresOf(
  account: {
    readonly creditLimit: number | string | null | undefined;
    readonly currentBalance: number | string;
  },
  pendingSum: number | undefined,
  /** `moneyDecimalsForCode` of the account's currency; the fiat four when unknown. */
  decimals?: number,
): CreditFigures {
  const pendingInstallmentsTotal = roundMoney(pendingSum ?? 0, decimals);
  const limit =
    account.creditLimit === null || account.creditLimit === undefined
      ? null
      : Number(account.creditLimit);
  if (limit === null || !Number.isFinite(limit) || limit <= 0) {
    return { pendingInstallmentsTotal, availableCredit: null };
  }
  return {
    pendingInstallmentsTotal,
    availableCredit: sumMoney(
      [limit, Number(account.currentBalance), pendingInstallmentsTotal],
      decimals,
    ),
  };
}
