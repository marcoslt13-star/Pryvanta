-- Credit card installment purchases (docs/specs/credit-card-installments.md,
-- sections 3.3 and 5).
--
-- A purchase paid in N installments is N ledger rows. Each names its group, its
-- own number k (1..N), the count N and the date the purchase was made. On a card
-- with a monthly statement it also stores the statement it is on, as the last
-- day of that statement's cycle; on a card that charges every N days
-- (accounts.installment_interval_days) that column is null. There is no group
-- table: the group's total is the sum of its rows.
--
-- The unique index makes a retried create, which reuses its client-supplied
-- group id, meet the index instead of writing a second group. The partial index
-- serves the sum of an account's installments still to come.
--
-- Rollout: every column is nullable and only the new code writes them.
--
-- Re-runnable: every column and index is guarded, each constraint is dropped
-- before it is added.

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS installment_interval_days SMALLINT;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS chk_accounts_installment_interval_days;
ALTER TABLE accounts
  ADD CONSTRAINT chk_accounts_installment_interval_days CHECK (
    installment_interval_days IS NULL
    OR (account_type = 'CREDIT_CARD' AND installment_interval_days BETWEEN 7 AND 90)
  );

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS installment_group_id UUID;
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS installment_number SMALLINT;
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS installment_count SMALLINT;
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS purchase_date DATE;
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS statement_close_date DATE;

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS chk_transactions_installment;
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_installment CHECK (
    (installment_group_id IS NULL AND installment_number IS NULL
      AND installment_count IS NULL AND purchase_date IS NULL
      AND statement_close_date IS NULL)
    OR (installment_group_id IS NOT NULL AND installment_number IS NOT NULL
      AND installment_count IS NOT NULL AND purchase_date IS NOT NULL
      AND installment_count BETWEEN 2 AND 99
      AND installment_number BETWEEN 1 AND installment_count
      AND purchase_date <= transaction_date
      AND (statement_close_date IS NULL
        OR (purchase_date <= statement_close_date
          AND statement_close_date < transaction_date)))
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_installment_group_number
  ON transactions(installment_group_id, installment_number)
  WHERE installment_group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_installment_pending
  ON transactions(account_id, transaction_date)
  WHERE installment_group_id IS NOT NULL;

COMMENT ON COLUMN accounts.installment_interval_days IS
  'Set on a credit card that charges a purchase every N days instead of on a monthly statement.';
COMMENT ON COLUMN transactions.installment_group_id IS
  'The installment purchase this row is one installment of; shared by its rows (docs/specs/credit-card-installments.md).';
COMMENT ON COLUMN transactions.purchase_date IS
  'The date the installment purchase was made; transaction_date is the date the installment is paid.';
COMMENT ON COLUMN transactions.statement_close_date IS
  'The last day of the cycle of the card statement this installment is on; statement surfaces read COALESCE(statement_close_date, transaction_date).';
