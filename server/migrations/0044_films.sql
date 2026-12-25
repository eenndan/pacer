-- What is known of a lap's film besides the lap (SRV-44, src/domains/laps/films.ts): when it was last looked at, by nobody said, its small version, and how far it is on the way to be put away.
CREATE TABLE films (
  lap_id TEXT PRIMARY KEY REFERENCES laps(id) ON DELETE CASCADE, seen_at INTEGER NOT NULL, small_key TEXT, small TEXT,   -- small: {bytes, width, height}
  keep INTEGER NOT NULL DEFAULT 0,                    -- its driver said that it stays
  told TEXT, told_at INTEGER,                          -- what its driver was told is to come, 'small' or 'cover', and when
  less TEXT                                            -- what was done: only the small one is left, or the cover
) WITHOUT ROWID;
CREATE INDEX films_seen ON films(seen_at) WHERE keep = 0;
CREATE INDEX films_told ON films(told, told_at) WHERE told IS NOT NULL;
-- Of those there are nobody knows when they were seen: they count from today.
INSERT INTO films (lap_id, seen_at) SELECT id, unixepoch() * 1000 FROM laps WHERE clip_key IS NOT NULL;
