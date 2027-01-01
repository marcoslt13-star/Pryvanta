-- Brazilian balances: who wrote each one. INFORMED is typed by the user (or
-- written with a movement or opening load); TREASURY is worked out from the
-- Tesouro Nacional's published price and never overwrites an INFORMED one
-- (INV-BR-009). Expand only and re-runnable.

ALTER TABLE br_valuations ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'INFORMED';

ALTER TABLE br_valuations DROP CONSTRAINT IF EXISTS br_valuations_source_check;
ALTER TABLE br_valuations ADD CONSTRAINT br_valuations_source_check
    CHECK (source IN ('INFORMED', 'TREASURY'));
