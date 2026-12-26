-- Where the people of a club have laps that rank, and in which classes (SRV-99; docs/research/many-drivers.md): how many of them, of each class at each track. A club's page went through every place each of
-- them drove at for it, 16,000 rows for a club of a thousand. Counted from `drove` (0022), which has one row a driver, track and class, by the store itself, whoever writes; whom a reader does not see is
-- taken off when it is read (src/clubbed.ts). A closed club takes its rows with it.
CREATE TABLE club_drove (club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, track_id TEXT NOT NULL, vehicle_class TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (club_id, track_id, vehicle_class)) WITHOUT ROWID;

-- Somebody drove somewhere for the first time, or has no lap left there. (What they were the only one of goes first: a row is not written twice.)
CREATE TRIGGER drove_clubbed AFTER INSERT ON drove BEGIN
  INSERT INTO club_drove SELECT club_id, new.track_id, new.vehicle_class, 1 FROM club_members WHERE user_id = new.author_id AND left_at IS NULL ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER drove_unclubbed AFTER DELETE ON drove BEGIN
  DELETE FROM club_drove WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class AND n = 1 AND club_id IN (SELECT club_id FROM club_members WHERE user_id = old.author_id AND left_at IS NULL);
  UPDATE club_drove SET n = n - 1 WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class AND club_id IN (SELECT club_id FROM club_members WHERE user_id = old.author_id AND left_at IS NULL);
END;
-- Somebody came, came back, or left.
CREATE TRIGGER club_in_drove AFTER INSERT ON club_members WHEN new.left_at IS NULL BEGIN
  INSERT INTO club_drove SELECT new.club_id, track_id, vehicle_class, 1 FROM drove WHERE author_id = new.user_id ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER club_back_drove AFTER UPDATE OF left_at ON club_members WHEN new.left_at IS NULL AND old.left_at IS NOT NULL BEGIN
  INSERT INTO club_drove SELECT new.club_id, track_id, vehicle_class, 1 FROM drove WHERE author_id = new.user_id ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER club_left_drove AFTER UPDATE OF left_at ON club_members WHEN new.left_at IS NOT NULL AND old.left_at IS NULL BEGIN
  DELETE FROM club_drove WHERE club_id = old.club_id AND n = 1 AND (track_id, vehicle_class) IN (SELECT track_id, vehicle_class FROM drove WHERE author_id = old.user_id);
  UPDATE club_drove SET n = n - 1 WHERE club_id = old.club_id AND (track_id, vehicle_class) IN (SELECT track_id, vehicle_class FROM drove WHERE author_id = old.user_id);
END;
CREATE TRIGGER club_out_drove AFTER DELETE ON club_members WHEN old.left_at IS NULL BEGIN
  DELETE FROM club_drove WHERE club_id = old.club_id AND n = 1 AND (track_id, vehicle_class) IN (SELECT track_id, vehicle_class FROM drove WHERE author_id = old.user_id);
  UPDATE club_drove SET n = n - 1 WHERE club_id = old.club_id AND (track_id, vehicle_class) IN (SELECT track_id, vehicle_class FROM drove WHERE author_id = old.user_id);
END;
-- What is there already, after the triggers and not before them: whatever is driven, joined or left meanwhile is counted by them, and what is counted here takes the place of what they had. Before it they count
-- less than there is and never more, so nothing stays that is not there; begun from nothing, for the first of them were there without the others.
DELETE FROM club_drove;
INSERT INTO club_drove SELECT m.club_id, d.track_id, d.vehicle_class, COUNT(*) FROM club_members m CROSS JOIN drove d ON d.author_id = m.user_id WHERE m.left_at IS NULL GROUP BY 1, 2, 3 ON CONFLICT DO UPDATE SET n = excluded.n;
