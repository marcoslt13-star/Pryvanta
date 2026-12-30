-- Brazilian opening position: what the statement shows besides the balances
-- (income tax, IOF, B3 custody fee) and the rate contracted on each purchase.
-- NULL means not informed, never zero. Expand only and re-runnable.

ALTER TABLE br_applications ADD COLUMN IF NOT EXISTS contracted_rate NUMERIC(12,4);

ALTER TABLE br_valuations ADD COLUMN IF NOT EXISTS income_tax NUMERIC(24,8);
ALTER TABLE br_valuations ADD COLUMN IF NOT EXISTS iof NUMERIC(24,8);
ALTER TABLE br_valuations ADD COLUMN IF NOT EXISTS custody_fee NUMERIC(24,8);

ALTER TABLE br_valuations DROP CONSTRAINT IF EXISTS br_valuations_charges_check;
ALTER TABLE br_valuations ADD CONSTRAINT br_valuations_charges_check
    CHECK (income_tax >= 0 AND iof >= 0 AND custody_fee >= 0);
