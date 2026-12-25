-- Finding and ordering (SRV-4). `finds` has every beginning a name can be found by, folded as the page folds it (maths.ts `plain`: no accents, no capitals): "Ána López" is
-- 'ana lopez' and 'lopez', so a word's beginning is a range of the key. SQLite cannot fold, so a name written anywhere is laid into `unfolded` by the triggers, and
-- src/finds.ts folds what waits there before it looks (and the cron does). Whoever writes a name has nothing to do.
CREATE TABLE finds (kind TEXT NOT NULL, text TEXT NOT NULL, id TEXT NOT NULL, whole INTEGER NOT NULL, PRIMARY KEY (kind, text, id)) WITHOUT ROWID;   -- whole: the name itself, not a later word, a handle or a country
CREATE INDEX finds_of ON finds(kind, id);
CREATE TABLE unfolded (kind TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, other TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
INSERT INTO unfolded SELECT 'user', id, name, handle FROM users;
INSERT INTO unfolded SELECT 'track', id, name, country FROM tracks;
CREATE TRIGGER users_named AFTER INSERT ON users BEGIN INSERT OR REPLACE INTO unfolded VALUES ('user', new.id, new.name, new.handle); END;
CREATE TRIGGER users_renamed AFTER UPDATE OF name, handle ON users BEGIN INSERT OR REPLACE INTO unfolded VALUES ('user', new.id, new.name, new.handle); END;
CREATE TRIGGER users_unnamed AFTER DELETE ON users BEGIN DELETE FROM unfolded WHERE kind = 'user' AND id = old.id; DELETE FROM finds WHERE kind = 'user' AND id = old.id; END;
CREATE TRIGGER tracks_named AFTER INSERT ON tracks BEGIN INSERT OR REPLACE INTO unfolded VALUES ('track', new.id, new.name, new.country); END;
CREATE TRIGGER tracks_renamed AFTER UPDATE OF name, country ON tracks BEGIN INSERT OR REPLACE INTO unfolded VALUES ('track', new.id, new.name, new.country); END;
CREATE TRIGGER tracks_unnamed AFTER DELETE ON tracks BEGIN DELETE FROM unfolded WHERE kind = 'track' AND id = old.id; DELETE FROM finds WHERE kind = 'track' AND id = old.id; END;

-- The laps that rank (see.ts `ranks`, word for word, or the index is not used), quickest first: a class's record is the first row.
CREATE INDEX laps_record ON laps(track_id, vehicle_class, lap_time_s, created_at, id, level_s, author_id) WHERE visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL;
-- Newest first, all of them, and narrowed. The first takes the place of `laps_new`, whose ids ran the other way.
DROP INDEX laps_new;
CREATE INDEX laps_newest ON laps(created_at DESC, id DESC) WHERE gone_at IS NULL;
CREATE INDEX laps_class ON laps(vehicle_class, created_at DESC, id DESC) WHERE gone_at IS NULL;
CREATE INDEX laps_ready ON laps(created_at DESC, id DESC) WHERE gone_at IS NULL AND media_state = 'ready';
CREATE INDEX laps_studied ON laps(saves DESC, created_at DESC) WHERE saves >= 3;
CREATE INDEX comments_new ON comments(created_at);
