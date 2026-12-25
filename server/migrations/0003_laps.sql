-- One lap (SRV-3). What stands in `news.data` as `lap` and `by` are ids of laps (src/news.ts): whatever is told of a lap goes with it, by these.
CREATE INDEX news_lap ON news(json_extract(data, '$.lap'));
CREATE INDEX news_by ON news(json_extract(data, '$.by'));
CREATE INDEX news_key ON news(key);
CREATE INDEX news_who ON news(who_id);
-- A lap is deleted with all that hangs on it: without these each cascade reads a whole table.
CREATE INDEX tried_lap ON tried(lap_id);
CREATE INDEX review_asks_lap ON review_asks(lap_id);
CREATE INDEX collection_items_lap ON collection_items(lap_id);
CREATE INDEX comments_reply ON comments(reply_to);
CREATE INDEX goals_track ON goals(track_id);
CREATE INDEX challenges_track ON challenges(track_id);
CREATE INDEX duels_track ON duels(track_id);
CREATE INDEX tracks_length ON tracks(length_m);
CREATE INDEX laps_preparing ON laps(media_at) WHERE media_state = 'preparing';
-- The lap's telemetry in R2, a row of `blobs` like any file: one that belongs to nothing is cleaned away.
ALTER TABLE laps ADD COLUMN tele_key TEXT;
-- For a challenge that has ended (localApi.ts KeptPost): when the lap was first public, null: never (or, of the sample, since created_at); and what it was tagged
-- as before each change, [[until, class, conditions], ...].
ALTER TABLE laps ADD COLUMN open_at INTEGER;
ALTER TABLE laps ADD COLUMN tags TEXT;
UPDATE laps SET open_at = created_at WHERE visibility = 'public';
