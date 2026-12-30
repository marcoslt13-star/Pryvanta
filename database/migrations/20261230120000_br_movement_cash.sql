-- Brazilian movements: the account entry a movement posted (INV-BR-005).
-- NULL means the movement was recorded as history only. The entry is protected
-- by the application like a trade's cash leg; wiping the data may remove it,
-- which only clears the link. Expand only and re-runnable.

ALTER TABLE br_events ADD COLUMN IF NOT EXISTS cash_transaction_id UUID;

ALTER TABLE br_events DROP CONSTRAINT IF EXISTS br_events_cash_transaction_fkey;
ALTER TABLE br_events ADD CONSTRAINT br_events_cash_transaction_fkey FOREIGN KEY (cash_transaction_id)
    REFERENCES transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_br_events_cash ON br_events(cash_transaction_id);

CREATE OR REPLACE FUNCTION br_keep_events_immutable() RETURNS TRIGGER AS $$
BEGIN
    -- The one change: the account entry it pointed at was deleted (ON DELETE
    -- SET NULL, when the data is wiped). No figure of the movement may differ.
    IF NEW.cash_transaction_id IS NULL
       AND to_jsonb(NEW) - 'cash_transaction_id' = to_jsonb(OLD) - 'cash_transaction_id' THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'a recorded movement cannot be changed'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'br_event_immutable';
END;
$$ LANGUAGE plpgsql;
