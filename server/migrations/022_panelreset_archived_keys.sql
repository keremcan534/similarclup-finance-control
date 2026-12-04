-- Event keys of rows the launch reset archived and removed (server/tools/reset-app-data.ts). The app keeps its ids
-- going, so new events never reuse one; a late retry of an archived event is answered "duplicate" (ledger.ts
-- ingestEvent) instead of being booked again. Append-only, like the ledgers it stands for.
CREATE TABLE archived_event_keys (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('financial','wallet','usage')),
  payload_hash TEXT,
  archived_at TEXT NOT NULL,
  archive_file TEXT
);
CREATE TRIGGER archived_keys_no_update BEFORE UPDATE ON archived_event_keys BEGIN SELECT RAISE(ABORT, 'archived_event_keys değiştirilemez'); END;
CREATE TRIGGER archived_keys_no_delete BEFORE DELETE ON archived_event_keys BEGIN SELECT RAISE(ABORT, 'archived_event_keys silinemez'); END;
