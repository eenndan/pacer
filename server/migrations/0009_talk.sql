-- SRV-9: messages, stories, duels.
CREATE INDEX messages_gone ON messages(gone_at) WHERE gone_at IS NOT NULL AND (text <> '' OR attach IS NOT NULL);
DROP INDEX IF EXISTS highlights_by;   -- 0002 makes a narrower one of the name: a fresh store has both files
CREATE INDEX highlights_by ON highlights(by_id, at);
CREATE INDEX duels_new ON duels(asked_at DESC);
CREATE INDEX duels_due ON duels(ends_at) WHERE result IS NULL AND yes = 1;
-- Corners one lap has over another. The telemetry of a lap never changes, so it is counted once.
CREATE TABLE corner_scores (a_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, b_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, won TEXT NOT NULL, PRIMARY KEY (a_id, b_id)) WITHOUT ROWID;
CREATE INDEX corner_scores_b ON corner_scores(b_id);
