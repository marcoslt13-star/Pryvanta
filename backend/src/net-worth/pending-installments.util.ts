/**
 * What a card still owes beyond its ledger balance, as net worth counts it
 * (INV-INSTALLMENT-005, docs/specs/credit-card-installments.md section 6):
 * installments of purchases already made, and every other charge entered on a
 * credit card with a later date. Each is owed from the day it is entered, and
 * is in no balance until its own date.
 */
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { MonthlySnapshotRow } from "./net-worth-rows";

export interface PendingRow {
  month: string | Date;
  pending: string | number;
  account_id: string;
  account_type: string;
  account_sub_type: string | null;
  currency_code: string;
  is_closed: boolean | null;
}

/** A snapshot row with what is still to come on top of its ledger balance. */
export type NetWorthSnapshotRow = MonthlySnapshotRow & {
  /** Signed (negative for purchases); absent when nothing is to come. */
  readonly pending_installments?: number;
};

/**
 * Which rows `t` of account `account` are owed on `day` without being in that
 * day's balance. A transfer (a card payment posted ahead) is never one: the
 * money has not left the other account yet. For a day already past, a card row
 * counts only if it had been entered by then, so importing or typing rows today
 * does not raise old months.
 */
export function pendingCardRowSql(
  account: string,
  day: string,
  today: string,
): string {
  return `t.transaction_date > ${day}
      AND ((t.installment_group_id IS NOT NULL AND t.purchase_date <= ${day})
        OR (${account}.account_type = 'CREDIT_CARD'
            AND t.is_transfer IS NOT TRUE
            AND (${day} >= ${today} OR t.created_at::DATE <= ${day})))`;
}

/**
 * The signed sum still to come per month and account, as the second arm of the
 * net-worth snapshot statement: same parameters ($1 reader, $2 start, $3 end,
 * $4 joint ids, $5 the reader's today) and same account predicate. A month is
 * measured on its last day, or on today for the running month.
 */
export const PENDING_INSTALLMENTS_BY_MONTH_SQL = `
  SELECT d.month, 0 AS balance, NULL::NUMERIC AS market_value,
         a.id AS account_id, a.account_type, a.account_sub_type, a.currency_code,
         TO_CHAR(a.date_acquired, 'YYYY-MM-DD') AS date_acquired,
         a.is_closed, SUM(t.amount) AS pending
    FROM generate_series(
           DATE_TRUNC('month', $2::DATE)::TIMESTAMP,
           DATE_TRUNC('month', LEAST($3::DATE, $5::DATE))::TIMESTAMP,
           '1 month'::INTERVAL
         ) AS g(month_start)
   CROSS JOIN LATERAL (
         SELECT g.month_start::DATE AS month,
                LEAST((g.month_start + INTERVAL '1 month - 1 day')::DATE,
                      $5::DATE) AS day
         ) d
    JOIN transactions t
      ON t.transaction_date > d.day
     AND ${LEDGER_MOVEMENT_PREDICATE}
    JOIN accounts a ON a.id = t.account_id
   WHERE ((a.user_id = $1 AND a.exclude_from_net_worth = false)
          OR a.id = ANY($4::UUID[]))
     AND ${pendingCardRowSql("a", "d.day", "$5::DATE")}
   GROUP BY d.month, a.id`;

export function isPendingRow(
  row: MonthlySnapshotRow | PendingRow,
): row is PendingRow {
  return "pending" in row && row.pending != null;
}

/**
 * The snapshot rows with the pending sums on them. A card whose only rows are
 * future-dated has no snapshot row at all, so it gets one at a zero balance.
 * An account withheld from the running month stays withheld.
 */
function asSnapshot(p: PendingRow): MonthlySnapshotRow {
  return { ...p, balance: 0, market_value: null };
}

export function withPendingInstallments(
  snapshots: ReadonlyArray<MonthlySnapshotRow>,
  pending: ReadonlyArray<PendingRow>,
  monthOf: (row: MonthlySnapshotRow) => string,
  isWithheld: (accountId: string, month: string) => boolean,
): NetWorthSnapshotRow[] {
  if (pending.length === 0) return [...snapshots];
  const keyOf = (month: string, accountId: string) => `${month}|${accountId}`;
  // Only the months the series already has: an installment opens no month.
  const months = new Set(snapshots.map(monthOf));
  const byKey = new Map(
    pending.map((p) => [keyOf(monthOf(asSnapshot(p)), p.account_id), p]),
  );
  const present = new Set(
    snapshots.map((s) => keyOf(monthOf(s), s.account_id)),
  );
  const merged = snapshots.map((s) => {
    const p = byKey.get(keyOf(monthOf(s), s.account_id));
    return p ? { ...s, pending_installments: Number(p.pending) } : s;
  });
  const added = pending
    .map((p) => ({ p, month: monthOf(asSnapshot(p)) }))
    .filter(
      ({ p, month }) =>
        months.has(month) &&
        !present.has(keyOf(month, p.account_id)) &&
        !isWithheld(p.account_id, month),
    )
    .map(({ p, month }) => ({
      month,
      balance: 0,
      market_value: null,
      account_id: p.account_id,
      account_type: p.account_type,
      account_sub_type: p.account_sub_type,
      currency_code: p.currency_code,
      is_closed: p.is_closed,
      pending_installments: Number(p.pending),
    }));
  return [...merged, ...added];
}
