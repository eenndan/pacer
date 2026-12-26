-- The record book, kept (SRV-70; docs/research/many-drivers.md): with 200,000 laps every opening of it went through 900,000 rows to find again which laps ever held a record. Of each class at
-- each track its history, the oldest first and the one that stands last, and the quickest of anybody but its holder; each as [id, author, seconds, when, level_s, open_ms], which no change of a
-- lap changes. As for everybody ("ranks" of src/see.ts); a reader who does not see one of its people has it worked out for themselves (src/held.ts).
-- `steps` is null: a lap has come or gone since that may matter. Until it is worked out again nobody is answered from it.
CREATE TABLE held (track_id TEXT NOT NULL, vehicle_class TEXT NOT NULL, lap_id TEXT, author_id TEXT, best_s REAL, at INTEGER, second_s REAL, second_by TEXT, level INTEGER, steps TEXT, second TEXT, PRIMARY KEY (track_id, vehicle_class)) WITHOUT ROWID;
CREATE INDEX held_stale ON held(track_id, vehicle_class) WHERE steps IS NULL;
CREATE INDEX held_by ON held(author_id);
CREATE INDEX held_after ON held(second_by);
-- Home by pace begins with every record there is, the newest first; `level`: other laps of the very same time. Explore has those who came nearest to one.
CREATE INDEX held_new ON held(at DESC, lap_id DESC);
CREATE INDEX held_level ON held(track_id, vehicle_class) WHERE level > 0;
CREATE INDEX held_near ON held(second_s / best_s) WHERE second_s IS NOT NULL;
INSERT INTO held (track_id, vehicle_class) SELECT DISTINCT track_id, vehicle_class FROM drove;
WITH RECURSIVE s(track_id, cls, n, id) AS (
    SELECT h.track_id, h.vehicle_class, 0, (SELECT e.id FROM laps e WHERE e.track_id = h.track_id AND e.vehicle_class = h.vehicle_class AND e.visibility = 'public' AND e.gone_at IS NULL AND e.kept_by IS NULL AND e.demo = 0 AND e.hidden_at IS NULL ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) FROM held h WHERE h.steps IS NULL
    UNION ALL SELECT s.track_id, s.cls, s.n + 1, (SELECT e.id FROM laps e WHERE e.track_id = s.track_id AND e.vehicle_class = s.cls AND e.visibility = 'public' AND e.gone_at IS NULL AND e.kept_by IS NULL AND e.demo = 0 AND e.hidden_at IS NULL
      AND (e.created_at < l.created_at OR (e.created_at = l.created_at AND e.id < l.id)) ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) FROM s JOIN laps l ON l.id = s.id),
  f AS (SELECT s.track_id, s.cls, s.n, l.id, l.author_id, l.lap_time_s, l.created_at, json_array(l.id, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms) AS a FROM s CROSS JOIN laps l ON l.id = s.id),
  a AS (SELECT track_id, cls, json_group_array(json(a)) AS steps FROM (SELECT * FROM f ORDER BY track_id, cls, n DESC) GROUP BY track_id, cls)
UPDATE held SET lap_id = x.id, author_id = x.author_id, best_s = x.lap_time_s, at = x.created_at, steps = x.steps, second_s = x.second ->> 2, second_by = x.second ->> 1, level = x.level, second = x.second FROM (SELECT f.*, a.steps,
    (SELECT json_array(e.id, e.author_id, e.lap_time_s, e.created_at, e.level_s, e.open_ms) FROM laps e WHERE e.track_id = f.track_id AND e.vehicle_class = f.cls AND e.visibility = 'public' AND e.gone_at IS NULL AND e.kept_by IS NULL AND e.demo = 0 AND e.hidden_at IS NULL AND e.author_id <> f.author_id ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) AS second,
    (SELECT COUNT(*) FROM laps e WHERE e.track_id = f.track_id AND e.vehicle_class = f.cls AND e.visibility = 'public' AND e.gone_at IS NULL AND e.kept_by IS NULL AND e.demo = 0 AND e.hidden_at IS NULL AND e.lap_time_s = f.lap_time_s) - 1 AS level
    FROM a CROSS JOIN f ON f.track_id = a.track_id AND f.cls = a.cls AND f.n = 0) x WHERE held.track_id = x.track_id AND held.vehicle_class = x.cls;

-- A lap that comes matters where it is as quick as the second or quicker, or is put before the lap that holds the record; one that goes, where it is in there or as quick as the record.
CREATE TRIGGER held_in AFTER INSERT ON laps WHEN new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL BEGIN
  INSERT INTO held (track_id, vehicle_class) VALUES (new.track_id, new.vehicle_class) ON CONFLICT DO UPDATE SET steps = NULL WHERE steps IS NOT NULL AND (second_s IS NULL OR new.lap_time_s <= second_s OR new.created_at <= at);
END;
CREATE TRIGGER held_out AFTER DELETE ON laps WHEN old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL BEGIN
  UPDATE held SET steps = NULL WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class AND steps IS NOT NULL AND (old.lap_time_s <= best_s OR old.id = second ->> 0 OR EXISTS (SELECT 1 FROM json_each(held.steps) s WHERE s.value ->> 0 = old.id));
END;
CREATE TRIGGER held_turned AFTER UPDATE OF track_id, author_id, vehicle_class, visibility, gone_at, kept_by, demo, hidden_at, lap_time_s, created_at, level_s, open_ms ON laps BEGIN
  UPDATE held SET steps = NULL WHERE old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL
    AND track_id = old.track_id AND vehicle_class = old.vehicle_class AND steps IS NOT NULL AND (old.lap_time_s <= best_s OR old.id = second ->> 0 OR EXISTS (SELECT 1 FROM json_each(held.steps) s WHERE s.value ->> 0 = old.id));
  INSERT INTO held (track_id, vehicle_class) SELECT new.track_id, new.vehicle_class WHERE new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL
    ON CONFLICT DO UPDATE SET steps = NULL WHERE steps IS NOT NULL AND (second_s IS NULL OR new.lap_time_s <= second_s OR new.created_at <= at);
END;
CREATE TRIGGER tracks_unheld AFTER DELETE ON tracks BEGIN DELETE FROM held WHERE track_id = old.id; END;

-- The laps that do not rank and are still somebody's to see (`allApart`): by whose they are, where all 30,000 of them were gone through for each reader.
CREATE INDEX laps_apart_by ON laps(author_id, visibility, track_id, vehicle_class, lap_time_s) WHERE (visibility <> 'public' OR kept_by IS NOT NULL OR demo <> 0 OR hidden_at IS NOT NULL);
CREATE INDEX laps_demo ON laps(track_id) WHERE demo <> 0;
