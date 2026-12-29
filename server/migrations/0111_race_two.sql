-- A second pair of hands on a race day, and a kart that is changed between heats (SRV-98).
-- Whom who runs the club lets type on that day. `off`: not any more; the row stays, for what they typed says by whom it is.
CREATE TABLE race_hands (race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, off INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (race_id, user_id)) WITHOUT ROWID;
CREATE INDEX race_hands_who ON race_hands(user_id);
-- From that heat on somebody has another kart; until the first of these it is the one of `race_drivers`.
CREATE TABLE race_karts (race_id TEXT NOT NULL, driver_id TEXT NOT NULL, heat INTEGER NOT NULL, kart TEXT NOT NULL, PRIMARY KEY (race_id, driver_id, heat),
  FOREIGN KEY (race_id, driver_id) REFERENCES race_drivers(race_id, id) ON DELETE CASCADE) WITHOUT ROWID;
-- Who typed it, and who struck it out or let it count again, where that is not who runs the club; 'gone': their account is deleted (domains/account/leave.ts).
ALTER TABLE race_times ADD COLUMN by_id TEXT;
ALTER TABLE race_times ADD COLUMN struck_by TEXT;
-- The number that was typed, where a phone may not have heard yet that it is another driver's.
ALTER TABLE race_times ADD COLUMN kart TEXT;
-- What was sent, by the key of each sending: one whose answer was lost comes again, and must not undo what somebody else has done since.
CREATE TABLE race_sent (race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE, key TEXT NOT NULL, PRIMARY KEY (race_id, key)) WITHOUT ROWID;
