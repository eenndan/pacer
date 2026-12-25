-- A day (SRV-46): everybody's laps of one track on one date. Only who is in it is kept, never a time or a place: those are asked of the laps.
-- from_at: midnight by the clock of whoever made it, and it lasts 24 hours; on_date: what that day is called.
CREATE TABLE days (id TEXT PRIMARY KEY, track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE, on_date TEXT NOT NULL, from_at INTEGER NOT NULL, to_at INTEGER NOT NULL, made_by TEXT REFERENCES users(id) ON DELETE SET NULL, made_at INTEGER NOT NULL, told INTEGER NOT NULL DEFAULT 0);
CREATE INDEX days_due ON days(to_at) WHERE told = 0;
CREATE INDEX days_track ON days(track_id);
CREATE INDEX days_maker ON days(made_by);
-- in_at: their yes; no_at: their no, or that they left; neither: asked, and not answered. asked_by: who asked, or whose link it was; NULL: they made it.
CREATE TABLE day_people (day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, asked_by TEXT REFERENCES users(id) ON DELETE SET NULL, asked_at INTEGER NOT NULL, in_at INTEGER, no_at INTEGER, PRIMARY KEY (day_id, user_id)) WITHOUT ROWID;
CREATE INDEX day_people_user ON day_people(user_id, asked_at DESC);
CREATE INDEX day_people_by ON day_people(asked_by);
-- By a lap's driver: put in though it was shared another day (1), or taken out (0).
CREATE TABLE day_laps (day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, within INTEGER NOT NULL, PRIMARY KEY (day_id, lap_id)) WITHOUT ROWID;
CREATE INDEX day_laps_lap ON day_laps(lap_id);
CREATE TABLE day_words (id TEXT PRIMARY KEY, day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX day_words_of ON day_words(day_id, at);
CREATE INDEX day_words_by ON day_words(by_id);
-- A link's secret is kept as its hash.
CREATE TABLE day_links (hash TEXT PRIMARY KEY, day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ends_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX day_links_day ON day_links(day_id);
CREATE INDEX day_links_by ON day_links(by_id);
CREATE INDEX day_links_end ON day_links(ends_at);
-- Nobody in it: gone, also when an account is closed.
CREATE TRIGGER day_left AFTER UPDATE OF in_at ON day_people WHEN NEW.in_at IS NULL
BEGIN DELETE FROM days WHERE id = NEW.day_id AND NOT EXISTS (SELECT 1 FROM day_people WHERE day_id = NEW.day_id AND in_at IS NOT NULL); END;
CREATE TRIGGER day_out AFTER DELETE ON day_people
BEGIN DELETE FROM days WHERE id = OLD.day_id AND NOT EXISTS (SELECT 1 FROM day_people WHERE day_id = OLD.day_id AND in_at IS NOT NULL); END;
