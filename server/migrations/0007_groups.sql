-- Clubs and challenges (SRV-7).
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
CREATE INDEX challenges_of_club ON challenges(club_id, ends_at);
CREATE INDEX challenges_where ON challenges(track_id, vehicle_class, ends_at);

-- What a club's people keep for each other (web/src/clubs/data.ts): 'day', 'note', 'corner' (key: the week), 'cover' (key: ''). v: the rest of the record.
CREATE TABLE club_things (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, kind TEXT NOT NULL, key TEXT, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, v TEXT NOT NULL, UNIQUE (club_id, kind, key));
CREATE INDEX club_things_of ON club_things(club_id, kind, at DESC);
CREATE INDEX club_things_by ON club_things(by_id);
CREATE INDEX club_was_user ON club_was(user_id);
