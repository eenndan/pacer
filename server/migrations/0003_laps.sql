-- One lap (SRV-3). What stands in `news.data` as `lap` and `by` are ids of laps (src/news.ts): whatever is told of a lap goes with it, by these.
CREATE INDEX IF NOT EXISTS news_lap ON news(json_extract(data, '$.lap'));
CREATE INDEX IF NOT EXISTS news_by ON news(json_extract(data, '$.by'));
CREATE INDEX IF NOT EXISTS news_key ON news(key);
CREATE INDEX IF NOT EXISTS news_who ON news(who_id);
-- A lap is deleted with all that hangs on it: without these each cascade reads a whole table.
CREATE INDEX IF NOT EXISTS tried_lap ON tried(lap_id);
CREATE INDEX IF NOT EXISTS review_asks_lap ON review_asks(lap_id);
CREATE INDEX IF NOT EXISTS collection_items_lap ON collection_items(lap_id);
CREATE INDEX IF NOT EXISTS comments_reply ON comments(reply_to);
CREATE INDEX IF NOT EXISTS goals_track ON goals(track_id);
CREATE INDEX IF NOT EXISTS challenges_track ON challenges(track_id);
CREATE INDEX IF NOT EXISTS duels_track ON duels(track_id);
CREATE INDEX IF NOT EXISTS tracks_length ON tracks(length_m);
CREATE INDEX IF NOT EXISTS laps_preparing ON laps(media_at) WHERE media_state = 'preparing';
-- The lap's telemetry in R2, a row of `blobs` like any file: one that belongs to nothing is cleaned away.
ALTER TABLE laps ADD COLUMN tele_key TEXT;
-- For a challenge that has ended (localApi.ts KeptPost): when the lap was first public, null: never (or, of the sample, since created_at); and what it was tagged
-- as before each change, [[until, class, conditions], ...].
ALTER TABLE laps ADD COLUMN open_at INTEGER;
ALTER TABLE laps ADD COLUMN tags TEXT;
UPDATE laps SET open_at = created_at WHERE visibility = 'public';
