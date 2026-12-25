-- (SRV-34.) How far a lap's time is known, whole ms, as its page said when it was posted; NULL: not said, or no more than any clock leaves open. It takes from the lead of its own
-- lap and brings it nothing (web/src/compare/level.ts placeLevel). The indexes that answer records, boards and honours alone (0012) hold it too.
ALTER TABLE laps ADD COLUMN open_ms INTEGER CHECK (open_ms BETWEEN 1 AND 2000);
DROP INDEX laps_record;
CREATE INDEX laps_record ON laps(track_id, vehicle_class, lap_time_s, created_at, id, level_s, open_ms, author_id, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
DROP INDEX laps_ranked;
CREATE INDEX laps_ranked ON laps(track_id, vehicle_class, author_id, lap_time_s, created_at, id, level_s, open_ms, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
DROP INDEX laps_told;
CREATE INDEX laps_told ON laps(track_id, vehicle_class, created_at, id, lap_time_s, author_id, level_s, open_ms, visibility, gone_at, kept_by, demo, hidden_at) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
