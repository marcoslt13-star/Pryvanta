-- Brazilian investments: movements of the titles held (specification 4).
CREATE TABLE IF NOT EXISTS br_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES br_assets(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    application_id UUID REFERENCES br_applications(id) ON DELETE CASCADE,
    reversed_event_id UUID,
    idempotency_key UUID NOT NULL,
    event_type VARCHAR(20) NOT NULL CHECK (event_type IN
        ('BUY', 'INTEREST', 'AMORTISATION', 'REDEMPTION', 'MATURITY', 'FEE', 'COME_COTAS', 'REVERSAL')),
    trade_date DATE NOT NULL,
    gross NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (gross >= 0),
    income_tax NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (income_tax >= 0),
    iof NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (iof >= 0),
    fees NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (fees >= 0),
    note VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE br_events DROP CONSTRAINT IF EXISTS br_events_reversed_fkey;
ALTER TABLE br_events ADD CONSTRAINT br_events_reversed_fkey FOREIGN KEY (reversed_event_id)
    REFERENCES br_events(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX IF NOT EXISTS idx_br_events_key ON br_events(user_id, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_br_events_reversed ON br_events(reversed_event_id);
CREATE INDEX IF NOT EXISTS idx_br_events_position ON br_events(user_id, asset_id, account_id);

CREATE TABLE IF NOT EXISTS br_event_allocations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES br_events(id) ON DELETE CASCADE,
    application_id UUID NOT NULL REFERENCES br_applications(id) ON DELETE CASCADE,
    principal NUMERIC(24,8) CHECK (principal >= 0),
    quantity NUMERIC(24,8) CHECK (quantity >= 0),
    closes BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_br_event_allocations_event ON br_event_allocations(event_id);
CREATE INDEX IF NOT EXISTS idx_br_event_allocations_application ON br_event_allocations(application_id);
CREATE INDEX IF NOT EXISTS idx_br_event_allocations_user ON br_event_allocations(user_id);

ALTER TABLE br_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_events_isolation ON br_events;
CREATE POLICY br_events_isolation ON br_events
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE br_event_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS br_event_allocations_isolation ON br_event_allocations;
CREATE POLICY br_event_allocations_isolation ON br_event_allocations
  USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
  WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

-- INV-BR-001: a recorded movement is never changed; a correction reverses it.
CREATE OR REPLACE FUNCTION br_keep_events_immutable() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'a recorded movement cannot be changed'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'br_event_immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS br_events_immutable ON br_events;
CREATE TRIGGER br_events_immutable BEFORE UPDATE ON br_events
    FOR EACH ROW EXECUTE FUNCTION br_keep_events_immutable();
