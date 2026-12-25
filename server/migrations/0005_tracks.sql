-- Tracks and records (SRV-5). The laps that rank, by the very words of `ranks` (src/see.ts): SQLite takes such an index only where the question says the same.
-- Each driver's best, and what a driver had driven before a lap.
CREATE INDEX laps_ranked ON laps(track_id, vehicle_class, author_id, lap_time_s, created_at, id) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
-- As they were shared: a record's history without sorting.
CREATE INDEX laps_told ON laps(track_id, vehicle_class, created_at, id, lap_time_s, author_id, level_s) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
-- The quickest of a track, whatever its class.
CREATE INDEX laps_quick ON laps(track_id, lap_time_s, created_at, id, author_id) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
-- The others: few, and the only ones of which it must be asked who sees them.
CREATE INDEX laps_apart ON laps(track_id) WHERE (visibility <> 'public' OR kept_by IS NOT NULL OR demo <> 0 OR hidden_at IS NOT NULL);
CREATE INDEX users_banned ON users(id) WHERE banned_at IS NOT NULL;
CREATE INDEX tracks_added ON tracks(added_by) WHERE added_by IS NOT NULL;
-- A lap's clock alone, out of its telemetry (web/src/social/clocks.ts): its steps in ms, JSON. Made the first time somebody asks (src/tracks.ts).
CREATE TABLE lap_clocks (lap_id TEXT PRIMARY KEY REFERENCES laps(id) ON DELETE CASCADE, steps TEXT NOT NULL);
