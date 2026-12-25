-- (SRV-4; after the parts whose indexes these are.) SQLite reads a lap's row to look at what the index's own WHERE has said already, unless the index holds those columns too: a dozen
-- bytes a lap, and records, boards, counts and honours are answered from the index alone.
DROP INDEX laps_record;
CREATE INDEX laps_record ON laps(track_id, vehicle_class, lap_time_s, created_at, id, level_s, author_id, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
DROP INDEX laps_ranked;
CREATE INDEX laps_ranked ON laps(track_id, vehicle_class, author_id, lap_time_s, created_at, id, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
DROP INDEX laps_told;
CREATE INDEX laps_told ON laps(track_id, vehicle_class, created_at, id, lap_time_s, author_id, level_s, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
DROP INDEX laps_quick;
CREATE INDEX laps_quick ON laps(track_id, lap_time_s, created_at, id, author_id, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
