-- How a person's browser had one lap on another by their films (SRV-62), for what they posted of the two: a comparison, a message, a review, a duel. One a person and pair, however often they post it.
-- at: web/src/compare/lay.ts, some 500 letters.
CREATE TABLE laid (by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, on_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, at TEXT NOT NULL, made_at INTEGER NOT NULL, PRIMARY KEY (by_id, on_id, lap_id)) WITHOUT ROWID;
CREATE INDEX laid_on ON laid(on_id);
CREATE INDEX laid_lap ON laid(lap_id);
-- Another film, or none: what was read of the old one is of no use. Put away for its small version or its cover (SRV-44) it is the same film, and was read already.
CREATE TRIGGER laid_film AFTER UPDATE OF clip_key ON laps WHEN NEW.clip_key IS NOT OLD.clip_key AND NOT EXISTS (SELECT 1 FROM films WHERE lap_id = NEW.id AND told = 'done')
BEGIN DELETE FROM laid WHERE on_id = NEW.id; DELETE FROM laid WHERE lap_id = NEW.id; END;
