-- With 20,000 drivers (SRV-70; docs/research/many-drivers.md): how many follow somebody was counted from the ties each time their name came up with a figure, 14,000 rows for one
-- whom many follow. The store counts it, whoever writes a tie, and also when an account is closed.
ALTER TABLE users ADD COLUMN followers INTEGER NOT NULL DEFAULT 0;
UPDATE users SET followers = (SELECT COUNT(*) FROM ties WHERE kind = 'follow' AND to_id = users.id) WHERE id IN (SELECT to_id FROM ties WHERE kind = 'follow');
CREATE TRIGGER ties_in AFTER INSERT ON ties WHEN NEW.kind = 'follow' BEGIN UPDATE users SET followers = followers + 1 WHERE id = NEW.to_id; END;
CREATE TRIGGER ties_out AFTER DELETE ON ties WHEN OLD.kind = 'follow' BEGIN UPDATE users SET followers = followers - 1 WHERE id = OLD.to_id; END;
-- A club's members by one more or less, where all of them were counted for each that came or went (0007).
DROP TRIGGER club_in;
CREATE TRIGGER club_in AFTER INSERT ON club_members WHEN NEW.left_at IS NULL
BEGIN UPDATE clubs SET members = members + 1 WHERE id = NEW.club_id; END;
DROP TRIGGER club_turn;
CREATE TRIGGER club_turn AFTER UPDATE OF left_at ON club_members WHEN (NEW.left_at IS NULL) <> (OLD.left_at IS NULL)
BEGIN
  UPDATE clubs SET members = members + CASE WHEN NEW.left_at IS NULL THEN 1 ELSE -1 END WHERE id = NEW.club_id;
  DELETE FROM clubs WHERE id = NEW.club_id AND members = 0;
END;
DROP TRIGGER club_out;
CREATE TRIGGER club_out AFTER DELETE ON club_members WHEN OLD.left_at IS NULL
BEGIN
  UPDATE clubs SET members = members - 1 WHERE id = OLD.club_id;
  DELETE FROM clubs WHERE id = OLD.club_id AND members = 0;
END;
-- What is reported about a closed account's things is looked up by the thing alone.
CREATE INDEX reports_of ON reports(about_id);
