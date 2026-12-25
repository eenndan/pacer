-- Clubs and challenges (SRV-7).
-- When a lap was first public, if not from the start, and what it was called before each edit: "once a challenge has ended none can come in" is asked of these two.
-- Kept by the store itself, whoever changes a lap.
ALTER TABLE laps ADD COLUMN opened_at INTEGER;
CREATE TABLE lap_tags (n INTEGER PRIMARY KEY, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, until INTEGER NOT NULL, vehicle_class TEXT NOT NULL, conditions TEXT NOT NULL);
CREATE INDEX lap_tags_lap ON lap_tags(lap_id, until);
CREATE TRIGGER laps_shut AFTER UPDATE OF visibility ON laps WHEN OLD.visibility = 'public' AND NEW.visibility <> 'public' AND OLD.opened_at IS NULL
BEGIN UPDATE laps SET opened_at = created_at WHERE id = NEW.id; END;
CREATE TRIGGER laps_opened AFTER UPDATE OF visibility ON laps WHEN OLD.visibility <> 'public' AND NEW.visibility = 'public' AND OLD.opened_at IS NULL
BEGIN UPDATE laps SET opened_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = NEW.id; END;
CREATE TRIGGER laps_tagged AFTER UPDATE OF vehicle_class, conditions ON laps WHEN OLD.vehicle_class <> NEW.vehicle_class OR OLD.conditions <> NEW.conditions
BEGIN INSERT INTO lap_tags (lap_id, until, vehicle_class, conditions) VALUES (OLD.id, CAST(unixepoch('subsec') * 1000 AS INTEGER), OLD.vehicle_class, OLD.conditions); END;
-- The laps of a track and a class by when they were shared: what a challenge reads.
CREATE INDEX laps_shared ON laps(track_id, vehicle_class, created_at) WHERE gone_at IS NULL;

-- club_members has a person's last stay; those before it are here, for the challenges that ended meanwhile.
CREATE TABLE club_was (club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, joined_at INTEGER NOT NULL, left_at INTEGER NOT NULL, PRIMARY KEY (club_id, user_id, joined_at)) WITHOUT ROWID;
-- How many are in it, and a club nobody is in is gone: in the statement that changes it, so that nobody can come in between. Also when an account is closed.
ALTER TABLE clubs ADD COLUMN members INTEGER NOT NULL DEFAULT 0;
CREATE INDEX clubs_big ON clubs(members DESC, name_key);
CREATE TRIGGER club_in AFTER INSERT ON club_members
BEGIN UPDATE clubs SET members = (SELECT COUNT(*) FROM club_members WHERE club_id = NEW.club_id AND left_at IS NULL) WHERE id = NEW.club_id; END;
CREATE TRIGGER club_turn AFTER UPDATE OF left_at ON club_members
BEGIN
  UPDATE clubs SET members = (SELECT COUNT(*) FROM club_members WHERE club_id = NEW.club_id AND left_at IS NULL) WHERE id = NEW.club_id;
  DELETE FROM clubs WHERE id = NEW.club_id AND members = 0;
END;
CREATE TRIGGER club_out AFTER DELETE ON club_members
BEGIN
  UPDATE clubs SET members = (SELECT COUNT(*) FROM club_members WHERE club_id = OLD.club_id AND left_at IS NULL) WHERE id = OLD.club_id;
  DELETE FROM clubs WHERE id = OLD.club_id AND members = 0;
END;

-- closed: ended by its maker before its time. told: 1 its last day, 2 its end.
ALTER TABLE challenges ADD COLUMN closed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE challenges ADD COLUMN told INTEGER NOT NULL DEFAULT 0;
CREATE INDEX challenges_due ON challenges(ends_at) WHERE told < 2;
CREATE INDEX challenges_club ON challenges(club_id, ends_at);
CREATE INDEX challenges_track ON challenges(track_id, vehicle_class, ends_at);

-- What a club's people keep for each other (web/src/clubs/data.ts): 'day', 'note', 'corner' (key: the week), 'cover' (key: ''). v: the rest of the record.
CREATE TABLE club_things (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, kind TEXT NOT NULL, key TEXT, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, v TEXT NOT NULL, UNIQUE (club_id, kind, key));
CREATE INDEX club_things_of ON club_things(club_id, kind, at DESC);
