-- What a full store cost (SRV-17; docs/BACKEND-PLAN.md): how many ranked laps each driver has of a class at a track, and of that how many laps and drivers each class at
-- each track has ('': the whole track), kept by the store itself. Tracks, Explore and Home by pace counted all laps there are for it. "Ranked" is `ranks` of src/see.ts,
-- word for word; whom a reader does not see is taken off when it is read. A row of `boards` stays when its laps are gone: it may have laps that do not rank.
CREATE TABLE drove (track_id TEXT NOT NULL, author_id TEXT NOT NULL, vehicle_class TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (track_id, author_id, vehicle_class)) WITHOUT ROWID;
CREATE INDEX drove_by ON drove(author_id);
CREATE TABLE boards (track_id TEXT NOT NULL, vehicle_class TEXT NOT NULL, laps INTEGER NOT NULL DEFAULT 0, drivers INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (track_id, vehicle_class)) WITHOUT ROWID;
INSERT INTO drove SELECT track_id, author_id, vehicle_class, COUNT(*) FROM laps l WHERE l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL GROUP BY 1, 2, 3;
INSERT INTO boards (track_id, vehicle_class) SELECT DISTINCT track_id, vehicle_class FROM laps UNION SELECT DISTINCT track_id, '' FROM laps;
UPDATE boards SET laps = (SELECT COALESCE(SUM(n), 0) FROM drove d WHERE d.track_id = boards.track_id AND (boards.vehicle_class = '' OR d.vehicle_class = boards.vehicle_class)),
  drivers = (SELECT COUNT(DISTINCT author_id) FROM drove d WHERE d.track_id = boards.track_id AND (boards.vehicle_class = '' OR d.vehicle_class = boards.vehicle_class));

CREATE TRIGGER drove_first AFTER INSERT ON drove BEGIN
  UPDATE boards SET laps = laps + new.n, drivers = drivers + 1 WHERE track_id = new.track_id AND vehicle_class = new.vehicle_class;
  UPDATE boards SET laps = laps + new.n, drivers = drivers + (SELECT COUNT(*) = 1 FROM drove WHERE track_id = new.track_id AND author_id = new.author_id) WHERE track_id = new.track_id AND vehicle_class = '';
END;
CREATE TRIGGER drove_again AFTER UPDATE OF n ON drove BEGIN
  UPDATE boards SET laps = laps + new.n - old.n WHERE track_id = new.track_id AND vehicle_class IN (new.vehicle_class, '');
END;
CREATE TRIGGER drove_last AFTER DELETE ON drove BEGIN
  UPDATE boards SET laps = laps - old.n, drivers = drivers - 1 WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class;
  UPDATE boards SET laps = laps - old.n, drivers = drivers - (SELECT COUNT(*) = 0 FROM drove WHERE track_id = old.track_id AND author_id = old.author_id) WHERE track_id = old.track_id AND vehicle_class = '';
END;
CREATE TRIGGER laps_in AFTER INSERT ON laps BEGIN
  INSERT INTO boards (track_id, vehicle_class) VALUES (new.track_id, new.vehicle_class), (new.track_id, '') ON CONFLICT DO NOTHING;
  INSERT INTO drove SELECT new.track_id, new.author_id, new.vehicle_class, 1 WHERE new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER laps_out AFTER DELETE ON laps WHEN old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL BEGIN
  UPDATE drove SET n = n - 1 WHERE track_id = old.track_id AND author_id = old.author_id AND vehicle_class = old.vehicle_class;
  DELETE FROM drove WHERE track_id = old.track_id AND author_id = old.author_id AND vehicle_class = old.vehicle_class AND n = 0;
END;
CREATE TRIGGER laps_turned AFTER UPDATE OF track_id, author_id, vehicle_class, visibility, gone_at, kept_by, demo, hidden_at ON laps BEGIN
  INSERT INTO boards (track_id, vehicle_class) VALUES (new.track_id, new.vehicle_class), (new.track_id, '') ON CONFLICT DO NOTHING;
  INSERT INTO drove SELECT new.track_id, new.author_id, new.vehicle_class, 1 WHERE new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL ON CONFLICT DO UPDATE SET n = n + 1;
  UPDATE drove SET n = n - 1 WHERE track_id = old.track_id AND author_id = old.author_id AND vehicle_class = old.vehicle_class AND old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL;
  DELETE FROM drove WHERE track_id = old.track_id AND author_id = old.author_id AND vehicle_class = old.vehicle_class AND n = 0;
END;
CREATE TRIGGER tracks_uncounted AFTER DELETE ON tracks BEGIN DELETE FROM boards WHERE track_id = old.id; END;

-- The first few of a club, and requests for a review as they are listed.
CREATE INDEX club_members_first ON club_members(club_id, joined_at, user_id) WHERE left_at IS NULL;
DROP INDEX review_asks_new;
CREATE INDEX review_asks_new ON review_asks(at DESC, id DESC);
-- What was said of late, without reading each comment.
DROP INDEX comments_new;
CREATE INDEX comments_new ON comments(created_at, lap_id, author_id, gone_at, hidden_at);
