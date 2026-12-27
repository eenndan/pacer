-- Every line may be run a second time, should it have been cut off between two.
-- Lists in the order they are asked for, and names without a second look (SRV-99; docs/research/many-drivers.md). Collections, the newest first: every one there is was read for the two dozen that are listed.
CREATE INDEX IF NOT EXISTS collections_new ON collections(at DESC, id DESC);
-- A name is found by any of its words and shown by the whole of it (src/finds.ts): with `whole` in here that is one row for each that was found, where every word of it was read, and the table for each of those.
-- The code before asks for it by name, so nothing stands between the two lines.
DROP INDEX IF EXISTS finds_of;
CREATE INDEX IF NOT EXISTS finds_of ON finds(kind, id, whole);
-- Everybody by name, where nothing is looked for yet, without the words in between.
CREATE INDEX IF NOT EXISTS finds_named ON finds(kind, text, id) WHERE whole = 1;
-- Laps that do not rank, at a track by who may see them and whose they are (src/see.ts `apartAt`): others' private ones were read to find the few that are the reader's to see. And those out of a file by where, too.
CREATE INDEX IF NOT EXISTS laps_apart_at ON laps(track_id, visibility, author_id) WHERE (visibility <> 'public' OR kept_by IS NOT NULL OR demo <> 0 OR hidden_at IS NOT NULL);
DROP INDEX IF EXISTS laps_kept;
CREATE INDEX IF NOT EXISTS laps_kept ON laps(kept_by, track_id) WHERE kept_by IS NOT NULL;
-- How many records each driver holds in the book as it is kept (`held`, its boards that are worked out), moved by one as those come and go. Explore counted all 13,600 boards for its six drivers. Once a day the clean-up counts them all anew
-- (src/domains/feeds/holders.ts).
CREATE TABLE IF NOT EXISTS holders (author_id TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS holders_most ON holders(n DESC, author_id);
CREATE TRIGGER IF NOT EXISTS holders_in AFTER INSERT ON held WHEN new.steps IS NOT NULL BEGIN INSERT INTO holders VALUES (new.author_id, 1) ON CONFLICT DO UPDATE SET n = n + 1; END;
CREATE TRIGGER IF NOT EXISTS holders_out AFTER DELETE ON held WHEN old.steps IS NOT NULL BEGIN
  UPDATE holders SET n = n - 1 WHERE author_id = old.author_id;
  DELETE FROM holders WHERE author_id = old.author_id AND n = 0;
END;
CREATE TRIGGER IF NOT EXISTS holders_turned AFTER UPDATE OF steps, author_id ON held WHEN (new.steps IS NULL) <> (old.steps IS NULL) OR new.author_id IS NOT old.author_id BEGIN
  INSERT INTO holders SELECT new.author_id, 1 WHERE new.steps IS NOT NULL ON CONFLICT DO UPDATE SET n = n + 1;
  UPDATE holders SET n = n - 1 WHERE author_id = old.author_id AND old.steps IS NOT NULL;
  DELETE FROM holders WHERE author_id = old.author_id AND n = 0;
END;
-- What is there already, after the triggers and not before them, so that it is right whether or not this file is run in one piece: what comes and goes meanwhile they count, and this takes the place of what they had. Before it they
-- have less than there is and never more, for nobody has less than none: so no row stays of somebody who holds nothing.
INSERT INTO holders SELECT author_id, COUNT(*) FROM held WHERE steps IS NOT NULL GROUP BY author_id ON CONFLICT DO UPDATE SET n = excluded.n;
