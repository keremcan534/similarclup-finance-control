-- Numbers audit (2 Dec 2026, stats#14/#15/#16/#23): a statement took every commission booked in its dates, so a weekly
-- and a monthly statement of the same party both paid them, and a commission booked late into an already stated week
-- was never paid and dropped out of "bekleyen". Each statement now records what it took (commission allocations,
-- payout adjustments, payouts made in the app); a later statement takes only what no live statement holds, and
-- "bekleyen" counts per party what is not yet on one. A cancelled statement's items are freed (deleted with it).
CREATE TABLE statement_items (
  id INTEGER PRIMARY KEY,
  statement_id INTEGER NOT NULL REFERENCES payout_statements(id),
  item_kind TEXT NOT NULL CHECK (item_kind IN ('allocation','adjustment','app_payout')),
  item_id INTEGER NOT NULL,
  UNIQUE (item_kind, item_id)
);
CREATE INDEX statement_items_statement ON statement_items(statement_id);

-- Statements written before this keep exactly what they took then (their dates); the first one wins where two overlapped.
INSERT OR IGNORE INTO statement_items (statement_id, item_kind, item_id)
  SELECT s.id, 'allocation', a.id FROM payout_statements s
    JOIN commission_allocations a ON a.beneficiary_type = s.party_type AND a.beneficiary_id = s.party_id AND a.booked_on BETWEEN s.period_start AND s.period_end
   WHERE s.status <> 'cancelled' ORDER BY s.id, a.id;
INSERT OR IGNORE INTO statement_items (statement_id, item_kind, item_id)
  SELECT s.id, 'adjustment', j.id FROM payout_statements s
    JOIN payout_adjustments j ON j.party_type = s.party_type AND j.party_id = s.party_id AND j.booked_on BETWEEN s.period_start AND s.period_end
   WHERE s.status <> 'cancelled' ORDER BY s.id, j.id;

-- stats#20: Google Play and the App Store give their commission back on a refund. A fee version says whether its
-- channel does: NULL (the default) = by the channel's kind (store: yes; card, bank, other: no), 1 / 0 set by hand.
-- Refund rows already booked keep the fee they were booked with.
ALTER TABLE channel_fee_versions ADD COLUMN refund_returns_fee INTEGER CHECK (refund_returns_fee IN (0, 1));
