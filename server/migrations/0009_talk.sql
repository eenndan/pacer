-- SRV-9: messages, stories, duels.
CREATE INDEX messages_gone ON messages(gone_at) WHERE gone_at IS NOT NULL AND (text <> '' OR attach IS NOT NULL);
CREATE INDEX highlights_by ON highlights(by_id, at);
CREATE INDEX duels_new ON duels(asked_at DESC);
CREATE INDEX duels_due ON duels(ends_at) WHERE result IS NULL AND yes = 1;
-- A driver's best on a track in a class, straight from the index.
CREATE INDEX laps_best ON laps(author_id, track_id, vehicle_class, lap_time_s, created_at) WHERE gone_at IS NULL;
-- Corners one lap has over another. The telemetry of a lap never changes, so it is counted once.
CREATE TABLE corner_scores (a_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, b_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, won TEXT NOT NULL, PRIMARY KEY (a_id, b_id)) WITHOUT ROWID;
CREATE INDEX corner_scores_b ON corner_scores(b_id);
