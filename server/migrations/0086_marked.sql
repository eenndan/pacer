-- What a reader's ties and own laps are known by (SRV-99; src/marked.ts): a figure that is another after each change of what the answer is made of, drawn by chance and not counted on, so that a
-- store put back from a copy never has a figure again that a page knows for something else. The database does it, whoever writes. No answer has these in it, and the code before does not mind them.
-- Each no larger than a number of JavaScript's holds: whoever reads a whole row there gets it as it is.
ALTER TABLE users ADD COLUMN ties_turn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN own_turn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE boards ADD COLUMN turn INTEGER NOT NULL DEFAULT 0;
UPDATE users SET ties_turn = (random() & 9007199254740991), own_turn = (random() & 9007199254740991);
UPDATE boards SET turn = (random() & 9007199254740991);
-- INSERT OR REPLACE passes the triggers of a deletion by: a row of ties, laps, marks or goals is never written so (or not without ON CONFLICT DO UPDATE in its place).
-- An UPDATE and no more: whoever is being deleted, and with them their ties and laps, has no row any more.
CREATE TRIGGER turn_tied AFTER INSERT ON ties WHEN new.kind IN ('follow', 'mute') BEGIN UPDATE users SET ties_turn = (random() & 9007199254740991) WHERE id IN (new.by_id, new.to_id); END;
CREATE TRIGGER turn_retied AFTER UPDATE ON ties BEGIN UPDATE users SET ties_turn = (random() & 9007199254740991) WHERE id IN (old.by_id, old.to_id, new.by_id, new.to_id); END;
CREATE TRIGGER turn_untied AFTER DELETE ON ties WHEN old.kind IN ('follow', 'mute') BEGIN UPDATE users SET ties_turn = (random() & 9007199254740991) WHERE id IN (old.by_id, old.to_id); END;
-- One's own laps, those kept from files too (their author is the keeper). Every column but how many liked, saved and said something, and what no answer in a list has
-- (scripts/try/marked.mjs holds the list against the table: a column that comes later is named here, by a trigger in place of this one, or there).
CREATE TRIGGER turn_lap AFTER INSERT ON laps BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = new.author_id; END;
CREATE TRIGGER turn_unlap AFTER DELETE ON laps BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = old.author_id; END;
CREATE TRIGGER turn_relap AFTER UPDATE OF id, author_id, track_id, lap_time_s, created_at, edited_at, vehicle_class, conditions, visibility, caption, mentions, setup, weight_kg, weight_for, sectors, session, level_s, open_ms, demo,
  media_state, media_line, poster_key, clip_key, clip, kept_by, said_by, hidden_at, gone_at, drove_on ON laps BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id IN (old.author_id, new.author_id); END;
-- What the lines of two laps say (0077): a list of one's own laps takes what is there, and any question that has the two beside each other puts it there, one that only reads too. An honour is said of the
-- quicker of the two where it came later, so it is its driver's laps that are another then. No row, or 0: the lines say nothing.
CREATE TRIGGER turn_lined AFTER INSERT ON laps_between WHEN new.ms > 0 BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = (SELECT q.author_id FROM laps q JOIN laps o ON o.id = CASE q.id WHEN new.a_id THEN new.b_id ELSE new.a_id END WHERE q.id IN (new.a_id, new.b_id) AND q.lap_time_s < o.lap_time_s AND (q.created_at > o.created_at OR (q.created_at = o.created_at AND q.id > o.id))); END;
CREATE TRIGGER turn_relined AFTER UPDATE ON laps_between BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id IN ((SELECT q.author_id FROM laps q JOIN laps o ON o.id = CASE q.id WHEN old.a_id THEN old.b_id ELSE old.a_id END WHERE q.id IN (old.a_id, old.b_id) AND q.lap_time_s < o.lap_time_s AND (q.created_at > o.created_at OR (q.created_at = o.created_at AND q.id > o.id))), (SELECT q.author_id FROM laps q JOIN laps o ON o.id = CASE q.id WHEN new.a_id THEN new.b_id ELSE new.a_id END WHERE q.id IN (new.a_id, new.b_id) AND q.lap_time_s < o.lap_time_s AND (q.created_at > o.created_at OR (q.created_at = o.created_at AND q.id > o.id)))); END;
CREATE TRIGGER turn_unlined AFTER DELETE ON laps_between WHEN old.ms > 0 BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = (SELECT q.author_id FROM laps q JOIN laps o ON o.id = CASE q.id WHEN old.a_id THEN old.b_id ELSE old.a_id END WHERE q.id IN (old.a_id, old.b_id) AND q.lap_time_s < o.lap_time_s AND (q.created_at > o.created_at OR (q.created_at = o.created_at AND q.id > o.id))); END;
-- What one marked among them, and what one drives for.
CREATE TRIGGER turn_marked AFTER INSERT ON marks WHEN new.what IN ('lap-like', 'lap-save') BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = new.by_id AND EXISTS (SELECT 1 FROM laps WHERE id = new.of_id AND author_id = new.by_id); END;
CREATE TRIGGER turn_unmarked AFTER DELETE ON marks WHEN old.what IN ('lap-like', 'lap-save') BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = old.by_id AND EXISTS (SELECT 1 FROM laps WHERE id = old.of_id AND author_id = old.by_id); END;
CREATE TRIGGER turn_goal AFTER INSERT ON goals BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = new.user_id; END;
CREATE TRIGGER turn_regoal AFTER UPDATE ON goals BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id IN (old.user_id, new.user_id); END;
CREATE TRIGGER turn_ungoal AFTER DELETE ON goals BEGIN UPDATE users SET own_turn = (random() & 9007199254740991) WHERE id = old.user_id; END;
-- A board: any lap that ranks there came, went or is another. For whom the record book as it is kept does not do (src/held.ts). As `ranks` of src/see.ts has it, word for word.
CREATE TRIGGER turn_board AFTER INSERT ON laps WHEN new.visibility = 'public' AND new.gone_at IS NULL AND new.kept_by IS NULL AND new.demo = 0 AND new.hidden_at IS NULL BEGIN
  INSERT INTO boards (track_id, vehicle_class, turn) VALUES (new.track_id, new.vehicle_class, (random() & 9007199254740991)) ON CONFLICT DO UPDATE SET turn = excluded.turn; END;
CREATE TRIGGER turn_unboard AFTER DELETE ON laps WHEN old.visibility = 'public' AND old.gone_at IS NULL AND old.kept_by IS NULL AND old.demo = 0 AND old.hidden_at IS NULL BEGIN
  UPDATE boards SET turn = (random() & 9007199254740991) WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class; END;
CREATE TRIGGER turn_reboard AFTER UPDATE OF id, track_id, author_id, vehicle_class, visibility, gone_at, kept_by, demo, hidden_at, lap_time_s, created_at, level_s, open_ms ON laps BEGIN
  INSERT INTO boards (track_id, vehicle_class, turn) VALUES (new.track_id, new.vehicle_class, (random() & 9007199254740991)) ON CONFLICT DO UPDATE SET turn = excluded.turn;
  UPDATE boards SET turn = (random() & 9007199254740991) WHERE track_id = old.track_id AND vehicle_class = old.vehicle_class; END;
-- What a track is called: for all at once, it is seldom another.
CREATE TRIGGER turn_track AFTER UPDATE OF id, name, country, length_m ON tracks BEGIN INSERT INTO upkeep (k, v, at) VALUES ('tracks', CAST((random() & 9007199254740991) AS TEXT), 0) ON CONFLICT DO UPDATE SET v = excluded.v; END;
-- Whom one's captions name is looked up each time, and mostly it is nobody.
CREATE INDEX laps_naming ON laps(author_id) WHERE mentions IS NOT NULL;

-- What a driver's page begins with (src/front.ts), without going through all their laps: of each track they were at their last lap there, the same of their films, and the nearest to the record among
-- the films and among the laps that do not rank. The last three hold only such laps.
CREATE INDEX laps_there ON laps(author_id, track_id, visibility, created_at, id, hidden_at) WHERE gone_at IS NULL AND kept_by IS NULL;
CREATE INDEX laps_filmed_there ON laps(author_id, track_id, visibility, created_at, id, hidden_at) WHERE media_state = 'ready' AND gone_at IS NULL AND kept_by IS NULL;
CREATE INDEX laps_filmed ON laps(author_id, visibility, demo, track_id, vehicle_class, lap_time_s, created_at, id, hidden_at) WHERE media_state = 'ready' AND gone_at IS NULL AND kept_by IS NULL;
CREATE INDEX laps_near ON laps(author_id, visibility, demo, track_id, vehicle_class, lap_time_s, created_at, id, hidden_at) WHERE gone_at IS NULL AND kept_by IS NULL AND (visibility <> 'public' OR demo <> 0 OR hidden_at IS NOT NULL);
