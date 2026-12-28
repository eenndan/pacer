-- A race day as who runs a club writes it down (SRV-98): karts and names, times by heat, what was struck out and why. Read by those who are in the club, by nobody else: most of those named have no account and were not asked.
-- What it says by its steps, and who came where: web/src/clubs/race.ts. `heats`: the surface of each, in order. `final_at`: when it was said to be final.
CREATE TABLE races (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, by_id TEXT REFERENCES users(id) ON DELETE SET NULL, at INTEGER NOT NULL, title TEXT NOT NULL, on_date TEXT NOT NULL, heats TEXT NOT NULL, final_at INTEGER);
CREATE INDEX races_of ON races(club_id, on_date DESC, at DESC, id);
CREATE INDEX races_by ON races(by_id) WHERE by_id IS NOT NULL;
-- `user_id`: who that is in the app, where one of the club has that very name, or says so.
CREATE TABLE race_drivers (race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE, id TEXT NOT NULL, kart TEXT NOT NULL, name TEXT NOT NULL, user_id TEXT REFERENCES users(id) ON DELETE SET NULL, PRIMARY KEY (race_id, id)) WITHOUT ROWID;
CREATE UNIQUE INDEX race_drivers_who ON race_drivers(user_id, race_id) WHERE user_id IS NOT NULL;
-- A time is its driver, its heat and itself: sent twice, it is there once. None is changed: a wrong one is struck out, and stays to be seen.
CREATE TABLE race_times (race_id TEXT NOT NULL, driver_id TEXT NOT NULL, heat INTEGER NOT NULL, ms INTEGER NOT NULL, at INTEGER NOT NULL, struck_at INTEGER, why TEXT, PRIMARY KEY (race_id, driver_id, heat, ms),
  FOREIGN KEY (race_id, driver_id) REFERENCES race_drivers(race_id, id) ON DELETE CASCADE) WITHOUT ROWID;
