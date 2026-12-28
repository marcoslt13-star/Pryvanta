-- The last four digits of the cards that pay from an account, learned when a
-- transaction read from a card receipt is saved (docs/specs/receipt-photo-entry.md).
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS card_last_digits TEXT[];
