-- What staff see of the server's own health (SRV-44, src/health.ts): counts by the hour, kinds and the names of questions alone, nobody and nothing of theirs. Kept for 14 days.
CREATE TABLE health (hour INTEGER NOT NULL, kind TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, worst INTEGER NOT NULL DEFAULT 0, last_at INTEGER NOT NULL, PRIMARY KEY (hour, kind, what)) WITHOUT ROWID;
-- One row each: 'cron' when it ran and what failed, 'storage' what is kept, 'sweep' how far the look for lost files is, 'backup' and 'restored' by scripts/keep.mjs.
CREATE TABLE upkeep (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
