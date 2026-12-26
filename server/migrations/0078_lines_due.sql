-- Leaderboards whose laps came, went or turned since the lines of their pairs were last settled (SRV-97; src/domains/tracks.ts `linesDue`): the clean-up works those out before anybody looks, where the
-- first look had time for 60. `vehicle_class` '' is the board of all classes together. A row goes once nothing of its board is
-- open and `n` is what it was: another lap may have come meanwhile.
CREATE TABLE lines_due (track_id TEXT NOT NULL, vehicle_class TEXT NOT NULL, at INTEGER NOT NULL DEFAULT (unixepoch()), n INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (track_id, vehicle_class)) WITHOUT ROWID;
INSERT INTO lines_due (track_id, vehicle_class) SELECT track_id, vehicle_class FROM boards WHERE laps > 1;
CREATE TRIGGER lines_in AFTER INSERT ON laps WHEN new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL BEGIN
  INSERT INTO lines_due (track_id, vehicle_class) VALUES (new.track_id, new.vehicle_class), (new.track_id, '') ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER lines_out AFTER DELETE ON laps WHEN old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL BEGIN
  INSERT INTO lines_due (track_id, vehicle_class) VALUES (old.track_id, old.vehicle_class), (old.track_id, '') ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER lines_turned AFTER UPDATE OF track_id, author_id, vehicle_class, visibility, gone_at, kept_by, demo, hidden_at, lap_time_s ON laps
  WHEN old.track_id <> new.track_id OR old.author_id <> new.author_id OR old.vehicle_class <> new.vehicle_class OR old.visibility <> new.visibility OR old.gone_at IS NOT new.gone_at OR old.kept_by IS NOT new.kept_by OR old.demo <> new.demo OR old.hidden_at IS NOT new.hidden_at OR old.lap_time_s <> new.lap_time_s BEGIN
  INSERT INTO lines_due (track_id, vehicle_class) SELECT track_id, k FROM (SELECT old.track_id, old.vehicle_class AS k UNION SELECT old.track_id, '') WHERE old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL ON CONFLICT DO UPDATE SET n = n + 1;
  INSERT INTO lines_due (track_id, vehicle_class) SELECT track_id, k FROM (SELECT new.track_id, new.vehicle_class AS k UNION SELECT new.track_id, '') WHERE new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL ON CONFLICT DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER tracks_undue AFTER DELETE ON tracks BEGIN DELETE FROM lines_due WHERE track_id = old.id; END;
