-- Explore and search with 20,000 drivers (SRV-70; docs/research/many-drivers.md).
-- What was shared and said at each track of late: everybody's laps that rank ("ranks" of src/see.ts) and what stands under them, since `lately_from`. Every comment of 30 days was gone through for
-- it. The sweep moves the beginning on (src/domains/feeds/lately.ts); a reader takes off what is older than 30 days by now, and what is not theirs to see.
CREATE TABLE lately (track_id TEXT PRIMARY KEY, laps INTEGER NOT NULL DEFAULT 0, said INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE TABLE lately_from (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL);
INSERT INTO lately_from VALUES (1, CAST(strftime('%s', 'now') AS INTEGER) * 1000 - 2592000000);
INSERT INTO lately (track_id, laps) SELECT l.track_id, SUM(l.created_at >= (SELECT at FROM lately_from)) FROM laps l WHERE l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL GROUP BY l.track_id;
UPDATE lately SET said = x.n FROM (SELECT l.track_id, COUNT(*) AS n FROM comments m CROSS JOIN laps l ON l.id = m.lap_id WHERE m.created_at >= (SELECT at FROM lately_from) AND m.gone_at IS NULL AND m.hidden_at IS NULL AND l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL GROUP BY l.track_id) x WHERE lately.track_id = x.track_id;
CREATE TRIGGER lately_said AFTER INSERT ON comments WHEN new.gone_at IS NULL AND new.hidden_at IS NULL BEGIN UPDATE lately SET said = said + 1 WHERE track_id = (SELECT l.track_id FROM laps l WHERE l.id = new.lap_id AND l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL AND new.created_at >= (SELECT at FROM lately_from)); END;
CREATE TRIGGER lately_unsaid AFTER DELETE ON comments WHEN old.gone_at IS NULL AND old.hidden_at IS NULL BEGIN UPDATE lately SET said = said - 1 WHERE track_id = (SELECT l.track_id FROM laps l WHERE l.id = old.lap_id AND l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL AND old.created_at >= (SELECT at FROM lately_from)); END;
CREATE TRIGGER lately_resaid AFTER UPDATE OF gone_at, hidden_at ON comments WHEN (new.gone_at IS NULL AND new.hidden_at IS NULL) <> (old.gone_at IS NULL AND old.hidden_at IS NULL) BEGIN
  UPDATE lately SET said = said + CASE WHEN new.gone_at IS NULL AND new.hidden_at IS NULL THEN 1 ELSE -1 END WHERE track_id = (SELECT l.track_id FROM laps l WHERE l.id = new.lap_id AND l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL AND new.created_at >= (SELECT at FROM lately_from));
END;
CREATE TRIGGER lately_in AFTER INSERT ON laps WHEN new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL BEGIN
  INSERT INTO lately (track_id, laps) VALUES (new.track_id, new.created_at >= (SELECT at FROM lately_from)) ON CONFLICT DO UPDATE SET laps = laps + excluded.laps;
END;
-- Before, not after: with the lap its comments go, and then nobody knows where they were.
CREATE TRIGGER lately_out BEFORE DELETE ON laps WHEN old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL BEGIN
  UPDATE lately SET laps = laps - (old.created_at >= (SELECT at FROM lately_from)), said = said - (SELECT COUNT(*) FROM comments m WHERE m.lap_id = old.id AND m.created_at >= (SELECT at FROM lately_from) AND m.gone_at IS NULL AND m.hidden_at IS NULL) WHERE track_id = old.track_id;
END;
CREATE TRIGGER lately_turned AFTER UPDATE OF track_id, visibility, gone_at, kept_by, demo, hidden_at ON laps WHEN (new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL) <> (old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL) OR new.track_id <> old.track_id BEGIN
  UPDATE lately SET laps = laps - (old.created_at >= (SELECT at FROM lately_from)), said = said - (SELECT COUNT(*) FROM comments m WHERE m.lap_id = old.id AND m.created_at >= (SELECT at FROM lately_from) AND m.gone_at IS NULL AND m.hidden_at IS NULL) WHERE track_id = old.track_id AND old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL;
  INSERT INTO lately (track_id, laps, said) SELECT new.track_id, new.created_at >= (SELECT at FROM lately_from), (SELECT COUNT(*) FROM comments m WHERE m.lap_id = new.id AND m.created_at >= (SELECT at FROM lately_from) AND m.gone_at IS NULL AND m.hidden_at IS NULL) WHERE new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL ON CONFLICT DO UPDATE SET laps = laps + excluded.laps, said = said + excluded.said;
END;
CREATE TRIGGER tracks_unlately AFTER DELETE ON tracks BEGIN DELETE FROM lately WHERE track_id = old.id; END;

-- Who holds how many records, out of the index alone.
DROP INDEX held_by;
CREATE INDEX held_by ON held(author_id) WHERE steps IS NOT NULL;

-- Names from the middle of a word on, 12 letters of each: a search for what few are called read every word of every name (src/finds.ts). All names are folded once more for it.
CREATE TABLE parts (kind TEXT NOT NULL, text TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, text, id)) WITHOUT ROWID;
CREATE INDEX parts_of ON parts(kind, id);
CREATE TRIGGER users_unparted AFTER DELETE ON users BEGIN DELETE FROM parts WHERE kind = 'user' AND id = old.id; END;
CREATE TRIGGER tracks_unparted AFTER DELETE ON tracks BEGIN DELETE FROM parts WHERE kind = 'track' AND id = old.id; END;
INSERT OR REPLACE INTO unfolded SELECT 'user', id, name, handle FROM users;
INSERT OR REPLACE INTO unfolded SELECT 'track', id, name, country FROM tracks;

-- The rings of stories: the newest first, until there are enough.
CREATE INDEX stories_new ON stories(at DESC, id DESC);

-- What the sweep looks for every quarter of an hour (src/cron.ts): it went through all news and all comments there are.
CREATE INDEX news_old ON news(at);
CREATE INDEX comments_gone ON comments(gone_at) WHERE gone_at IS NOT NULL;
CREATE INDEX reviews_gone ON reviews(gone_at) WHERE gone_at IS NOT NULL;
CREATE INDEX kept_gone ON kept(got_at) WHERE v IS NULL;
CREATE INDEX sessions_end ON sessions(ends_at);
