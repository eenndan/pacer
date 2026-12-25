-- When a record came here (SRV-10): `at` is the writer's clock and says which of two wins, this says what another device has not seen yet.
ALTER TABLE kept ADD COLUMN got_at INTEGER NOT NULL DEFAULT 0;
DROP INDEX IF EXISTS kept_at;
CREATE INDEX kept_got ON kept(user_id, got_at, c, id);
