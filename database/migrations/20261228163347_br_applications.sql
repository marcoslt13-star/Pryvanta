-- Opening load of the Brazilian market (docs/specs/brazil-investments.md
-- sections 2 and 9): the applications the user already holds and the balances
-- the institution shows. No money moves.
--
-- Expand only and re-runnable.

CREATE TABLE IF NOT EXISTS br_opening_loads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES br_assets(id),
    account_id UUID NOT NULL REFERENCES accounts(id),
    idempotency_key UUID NOT NULL,
    reference_date DATE NOT NULL,
    is_aggregate BOOLEAN NOT NULL DEFAULT false,
    -- Interest received before the load, already net. NULL means not informed.
    interest_received NUMERIC(24,8),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT br_opening_loads_interest_check CHECK (interest_received >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_br_opening_loads_key
    ON br_opening_loads(user_id, idempotency_key);

CREATE TABLE IF NOT EXISTS br_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    load_id UUID REFERENCES br_opening_loads(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES br_assets(id),
    account_id UUID NOT NULL REFERENCES accounts(id),
    -- NULL only on an aggregate position, whose history is unknown.
    application_date DATE,
    integralisation_date DATE,
    amount NUMERIC(24,8),
    quantity NUMERIC(24,8),
    purchase_costs NUMERIC(24,8),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT br_applications_values_check CHECK (
        amount > 0 AND quantity > 0 AND purchase_costs >= 0
    )
);

CREATE INDEX IF NOT EXISTS idx_br_applications_user ON br_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_br_applications_account ON br_applications(account_id);
CREATE INDEX IF NOT EXISTS idx_br_applications_asset ON br_applications(asset_id);

CREATE TABLE IF NOT EXISTS br_valuations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    application_id UUID NOT NULL REFERENCES br_applications(id) ON DELETE CASCADE,
    valuation_date DATE NOT NULL,
    gross_balance NUMERIC(24,8),
    net_balance NUMERIC(24,8),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT br_valuations_values_check CHECK (
        gross_balance >= 0 AND net_balance >= 0
        AND (gross_balance IS NOT NULL OR net_balance IS NOT NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_br_valuations_application_date
    ON br_valuations(application_id, valuation_date);

ALTER TABLE br_opening_loads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_opening_loads_isolation ON br_opening_loads;
CREATE POLICY br_opening_loads_isolation ON br_opening_loads
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE br_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_applications_isolation ON br_applications;
CREATE POLICY br_applications_isolation ON br_applications
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE br_valuations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_valuations_isolation ON br_valuations;
CREATE POLICY br_valuations_isolation ON br_valuations
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

-- INV-BR-004: an account holds Brazilian positions or international holdings,
-- never both. The advisory lock is shared among international writers, so they
-- never wait on each other, and exclusive for a Brazilian one.
CREATE OR REPLACE FUNCTION br_keep_account_exclusive()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'br_applications' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('br_account:' || NEW.account_id, 0));
    IF EXISTS (SELECT 1 FROM investment_transactions WHERE account_id = NEW.account_id) THEN
      RAISE EXCEPTION 'account already holds international investments'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'br_account_exclusive';
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('br_account:' || NEW.account_id, 0));
    IF EXISTS (SELECT 1 FROM br_applications WHERE account_id = NEW.account_id) THEN
      RAISE EXCEPTION 'account already holds Brazilian investments'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'br_account_exclusive';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS br_applications_account_exclusive ON br_applications;
CREATE TRIGGER br_applications_account_exclusive
  BEFORE INSERT OR UPDATE OF account_id ON br_applications
  FOR EACH ROW EXECUTE FUNCTION br_keep_account_exclusive();

DROP TRIGGER IF EXISTS investment_transactions_br_account_exclusive ON investment_transactions;
CREATE TRIGGER investment_transactions_br_account_exclusive
  BEFORE INSERT OR UPDATE OF account_id ON investment_transactions
  FOR EACH ROW EXECUTE FUNCTION br_keep_account_exclusive();
