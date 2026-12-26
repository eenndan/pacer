-- Under how many ms two laps are level by what their lines show of their two receivers (SRV-83; web/src/compare/apart.ts), worked out once for a pair that a leaderboard, a record or a duel has beside each
-- other: no line changes. a_id < b_id.
CREATE TABLE laps_between (a_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, b_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, ms INTEGER NOT NULL, PRIMARY KEY (a_id, b_id)) WITHOUT ROWID;
CREATE INDEX laps_between_b ON laps_between(b_id);
