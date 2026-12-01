-- The panel's Lucky Gift analysis only modelled the app's Şanslı hediyeler, retired with the other games (30 Nov 2026).
-- Its tables go (their triggers and index with them), with the Lucky reserve alert, the alerts it and the odds check
-- raised, and any Lucky table activation still waiting for approval.
DROP TABLE IF EXISTS lucky_gift_results;
DROP TABLE IF EXISTS lucky_gift_config_versions;
DROP TABLE IF EXISTS lucky_gift_configurations;
DELETE FROM alerts WHERE kind = 'lucky_reserve' OR ref LIKE 'lucky:%';
DELETE FROM alert_rules WHERE kind = 'lucky_reserve';
UPDATE approvals SET status = 'cancelled', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), decision_note = 'Lucky Gift kaldırıldı'
 WHERE action = 'lucky.activate' AND status = 'pending';
