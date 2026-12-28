-- Assets of the Brazilian market (docs/specs/brazil-investments.md section 2):
-- the instrument and its contracted terms. Account, amount and quantity belong
-- to the application.
--
-- Also adds the per-user market switch, and teaches the currency-reference
-- functions about br_assets.currency_code (and its nominal value).
--
-- Expand only and re-runnable.

CREATE TABLE IF NOT EXISTS br_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product VARCHAR(20) NOT NULL,
    name VARCHAR(255) NOT NULL,
    issuer_name VARCHAR(255), -- a fund may name none
    issuer_registry_number VARCHAR(14), -- CNPJ, stored without punctuation
    code VARCHAR(40),
    isin VARCHAR(12),
    currency_code VARCHAR(3) NOT NULL REFERENCES currencies(code),
    distributor VARCHAR(255),
    reference_document VARCHAR(255),
    note VARCHAR(2000),
    -- Contracted terms. NULL in a choice column means "to confirm".
    rate_form VARCHAR(12),
    contracted_rate NUMERIC(12,4), -- percent; what it is of is rate_form
    remuneration_kind VARCHAR(10),
    indexer VARCHAR(10),
    title_kind VARCHAR(30),
    conversion_date DATE,
    issue_date DATE,
    maturity_date DATE,
    interest_payment VARCHAR(12),
    first_interest_date DATE,
    liquidity VARCHAR(12),
    grace_end_date DATE,
    day_count VARCHAR(8),
    ipca_reference VARCHAR(16),
    fgc_coverage VARCHAR(12),
    guarantee VARCHAR(255),
    nominal_value NUMERIC(24,8),
    broker_fee_kind VARCHAR(12),
    broker_fee_value NUMERIC(24,8), -- percent, or an amount when FIXED
    debtor_name VARCHAR(255),
    issue_number VARCHAR(40),
    series VARCHAR(40),
    principal_repayment VARCHAR(14),
    payment_schedule VARCHAR(1000),
    trustee VARCHAR(255),
    fund_registry_number VARCHAR(14), -- CNPJ of the fund or class
    fund_category VARCHAR(16),
    fund_structure VARCHAR(8),
    fund_class VARCHAR(100),
    tax_regime VARCHAR(20),
    come_cotas VARCHAR(16),
    quotation_days INTEGER,
    settlement_days INTEGER,
    administrator VARCHAR(255),
    manager VARCHAR(255),
    anbima_code VARCHAR(20),
    benchmark VARCHAR(60),
    risk_rating VARCHAR(40),
    admin_fee_percent NUMERIC(12,4),
    performance_fee VARCHAR(255),
    start_date DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT br_assets_product_check CHECK (product IN (
        'CDB','RDB','LC','LF','LCI','LCA','LCD','LIG',
        'TESOURO_DIRETO','CRI','CRA','DEBENTURE','CPR',
        'FUND','FIDC','FIP',
        'SAVINGS','PENSION','COE','CRYPTO')),
    CONSTRAINT br_assets_issuer_check CHECK (product = 'FUND' OR issuer_name IS NOT NULL),
    CONSTRAINT br_assets_rate_form_check
        CHECK (rate_form IN ('CDI_PERCENT','CDI_PLUS','IPCA_PLUS','SELIC_PLUS','PREFIXED')),
    CONSTRAINT br_assets_remuneration_kind_check
        CHECK (remuneration_kind IN ('FIXED','FLOATING','HYBRID')),
    CONSTRAINT br_assets_indexer_check
        CHECK (indexer IN ('PREFIXED','CDI','SELIC','IPCA','IGPM','TR')),
    CONSTRAINT br_assets_title_kind_check CHECK (title_kind IN (
        'SELIC','PREFIXADO','PREFIXADO_JUROS','IPCA','IPCA_JUROS','RENDA_MAIS','EDUCA_MAIS')),
    CONSTRAINT br_assets_interest_payment_check
        CHECK (interest_payment IN ('AT_MATURITY','MONTHLY','QUARTERLY','SEMIANNUAL','ANNUAL','OTHER')),
    CONSTRAINT br_assets_liquidity_check
        CHECK (liquidity IN ('AT_MATURITY','DAILY','AFTER_GRACE')),
    CONSTRAINT br_assets_day_count_check
        CHECK (day_count IN ('BUS_252','CAL_360','CAL_365')),
    CONSTRAINT br_assets_ipca_reference_check
        CHECK (ipca_reference IN ('PREVIOUS_MONTH','TWO_MONTHS_BEFORE')),
    CONSTRAINT br_assets_fgc_coverage_check
        CHECK (fgc_coverage IN ('ELIGIBLE','NOT_ELIGIBLE')),
    CONSTRAINT br_assets_broker_fee_kind_check
        CHECK (broker_fee_kind IN ('NONE','PERCENT_YEAR','PERCENT_TRADE','FIXED')),
    CONSTRAINT br_assets_principal_repayment_check
        CHECK (principal_repayment IN ('AT_MATURITY','INSTALLMENTS')),
    CONSTRAINT br_assets_fund_category_check
        CHECK (fund_category IN ('FIXED_INCOME','MULTIMARKET','EQUITY','FX','OTHER')),
    CONSTRAINT br_assets_fund_structure_check
        CHECK (fund_structure IN ('NONE','CLASS','SUBCLASS')),
    CONSTRAINT br_assets_tax_regime_check
        CHECK (tax_regime IN ('LONG_TERM','SHORT_TERM','EQUITY','EXEMPT')),
    CONSTRAINT br_assets_come_cotas_check
        CHECK (come_cotas IN ('SUBJECT','NOT_SUBJECT','NOT_APPLICABLE')),
    CONSTRAINT br_assets_days_check
        CHECK (COALESCE(quotation_days, 0) >= 0 AND COALESCE(settlement_days, 0) >= 0),
    CONSTRAINT br_assets_values_check
        CHECK (nominal_value > 0 AND broker_fee_value >= 0 AND admin_fee_percent >= 0)
);

CREATE INDEX IF NOT EXISTS idx_br_assets_user ON br_assets(user_id);

DROP TRIGGER IF EXISTS update_br_assets_updated_at ON br_assets;
CREATE TRIGGER update_br_assets_updated_at BEFORE UPDATE ON br_assets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE br_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_assets_isolation ON br_assets;
CREATE POLICY br_assets_isolation ON br_assets
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS brazil_market_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION currency_code_in_use_globally(p_code VARCHAR)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM shared_groups WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM shared_entries WHERE original_currency_code = p_code
    UNION ALL
    SELECT 1 FROM user_currency_preferences WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM exchange_rates
      WHERE from_currency = p_code OR to_currency = p_code
    UNION ALL SELECT 1 FROM exchange_rate_coverage
      WHERE from_currency = p_code OR to_currency = p_code
    UNION ALL SELECT 1 FROM accounts WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM transactions
      WHERE currency_code = p_code OR original_currency_code = p_code
    UNION ALL SELECT 1 FROM securities WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM bond_programs WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM bond_instruments WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM scheduled_transactions
      WHERE currency_code = p_code OR original_currency_code = p_code
    UNION ALL SELECT 1 FROM budgets WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM br_assets WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM warranties WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM retirement_plans WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM user_preferences WHERE default_currency = p_code
  )
$$;

REVOKE ALL ON FUNCTION currency_code_in_use_globally(VARCHAR) FROM PUBLIC;

CREATE OR REPLACE FUNCTION currency_code_referenced_by_data(p_code VARCHAR)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM shared_groups WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM shared_entries WHERE original_currency_code = p_code
    UNION ALL SELECT 1 FROM exchange_rates
      WHERE from_currency = p_code OR to_currency = p_code
    UNION ALL SELECT 1 FROM exchange_rate_coverage
      WHERE from_currency = p_code OR to_currency = p_code
    UNION ALL SELECT 1 FROM accounts WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM transactions
      WHERE currency_code = p_code OR original_currency_code = p_code
    UNION ALL SELECT 1 FROM securities WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM bond_programs WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM bond_instruments WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM scheduled_transactions
      WHERE currency_code = p_code OR original_currency_code = p_code
    UNION ALL SELECT 1 FROM budgets WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM br_assets WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM warranties WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM retirement_plans WHERE currency_code = p_code
    UNION ALL SELECT 1 FROM user_preferences WHERE default_currency = p_code
  )
$$;

REVOKE ALL ON FUNCTION currency_code_referenced_by_data(VARCHAR) FROM PUBLIC;

CREATE OR REPLACE FUNCTION currency_code_used_by_other_users(p_code VARCHAR, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_currency_preferences
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM user_preferences
      WHERE default_currency = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM accounts
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM transactions
      WHERE (currency_code = p_code OR original_currency_code = p_code)
        AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM securities
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM scheduled_transactions
      WHERE (currency_code = p_code OR original_currency_code = p_code)
        AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM budgets
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM br_assets
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM warranties
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM retirement_plans
      WHERE currency_code = p_code AND user_id <> p_user_id
    UNION ALL SELECT 1 FROM shared_groups g
      WHERE g.currency_code = p_code
        AND (g.owner_user_id <> p_user_id OR EXISTS (
          SELECT 1 FROM shared_memberships m
           WHERE m.group_id = g.id AND m.revoked_at IS NULL
             AND m.user_id IS DISTINCT FROM p_user_id))
    UNION ALL SELECT 1 FROM shared_entries e
      JOIN shared_groups g ON g.id = e.group_id
      WHERE e.original_currency_code = p_code
        AND (g.owner_user_id <> p_user_id OR EXISTS (
          SELECT 1 FROM shared_memberships m
           WHERE m.group_id = g.id AND m.revoked_at IS NULL
             AND m.user_id IS DISTINCT FROM p_user_id))
  )
$$;

REVOKE ALL ON FUNCTION currency_code_used_by_other_users(VARCHAR, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION currency_codes_referenced_by_user_data(p_user_id uuid)
RETURNS SETOF varchar
LANGUAGE sql
STABLE
AS $$
  SELECT code FROM (
    SELECT currency_code AS code FROM shared_groups WHERE id IN (SELECT g.id FROM shared_groups g WHERE g.owner_user_id = p_user_id OR EXISTS (SELECT 1 FROM shared_memberships m WHERE m.group_id = g.id AND m.user_id = p_user_id AND m.revoked_at IS NULL))
    UNION SELECT original_currency_code FROM shared_entries WHERE group_id IN (SELECT g.id FROM shared_groups g WHERE g.owner_user_id = p_user_id OR EXISTS (SELECT 1 FROM shared_memberships m WHERE m.group_id = g.id AND m.user_id = p_user_id AND m.revoked_at IS NULL))
    UNION SELECT default_currency AS code FROM user_preferences WHERE user_id = p_user_id
    UNION SELECT currency_code FROM accounts WHERE user_id = p_user_id
    UNION SELECT currency_code FROM transactions WHERE user_id = p_user_id
    UNION SELECT original_currency_code FROM transactions WHERE user_id = p_user_id
    UNION SELECT currency_code FROM securities WHERE user_id = p_user_id
    UNION SELECT currency_code FROM scheduled_transactions WHERE user_id = p_user_id
    UNION SELECT original_currency_code FROM scheduled_transactions WHERE user_id = p_user_id
    UNION SELECT currency_code FROM budgets WHERE user_id = p_user_id
    UNION SELECT currency_code FROM br_assets WHERE user_id = p_user_id
    UNION SELECT currency_code FROM warranties WHERE user_id = p_user_id
    UNION SELECT currency_code FROM retirement_plans WHERE user_id = p_user_id
  ) referenced
  WHERE code IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION currency_min_decimal_places_in_use(p_code VARCHAR)
RETURNS smallint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(MAX(scale(trim_scale(amounts.amount))), 0)::smallint
  FROM (
    SELECT t.amount AS amount
      FROM transactions t JOIN accounts a ON a.id = t.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT t.original_amount
      FROM transactions t
      WHERE t.original_currency_code = p_code
    UNION ALL SELECT s.amount
      FROM transaction_splits s
      JOIN transactions t ON t.id = s.transaction_id
      JOIN accounts a ON a.id = t.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT v.amount
      FROM accounts a
      CROSS JOIN LATERAL (VALUES
        (a.opening_balance), (a.current_balance), (a.credit_limit),
        (a.low_balance_threshold), (a.high_balance_threshold)
      ) AS v(amount)
      WHERE a.currency_code = p_code
    UNION ALL SELECT ast.statement_balance
      FROM account_statements ast JOIN accounts a ON a.id = ast.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT st.amount
      FROM scheduled_transactions st JOIN accounts a ON a.id = st.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT st.original_amount
      FROM scheduled_transactions st
      WHERE st.original_currency_code = p_code
    UNION ALL SELECT ss.amount
      FROM scheduled_transaction_splits ss
      JOIN scheduled_transactions st ON st.id = ss.scheduled_transaction_id
      JOIN accounts a ON a.id = st.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT so.amount
      FROM scheduled_transaction_overrides so
      JOIN scheduled_transactions st ON st.id = so.scheduled_transaction_id
      JOIN accounts a ON a.id = st.account_id
      WHERE a.currency_code = p_code
    UNION ALL SELECT rly.amount
      FROM retirement_plan_limit_years rly
      JOIN retirement_plan_limits rl ON rl.id = rly.limit_id
      JOIN retirement_plans rp ON rp.id = rl.plan_id
      WHERE rp.currency_code = p_code
    UNION ALL SELECT ba.nominal_value
      FROM br_assets ba
      WHERE ba.currency_code = p_code
  ) AS amounts
$$;

REVOKE ALL ON FUNCTION currency_min_decimal_places_in_use(VARCHAR) FROM PUBLIC;
