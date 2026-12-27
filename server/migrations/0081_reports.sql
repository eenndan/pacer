-- (SRV-98) Reports in people's own words, also from somebody without an account: `words`, and whom to answer (`mail`, `name`) where they said so; both go 180 days after it was settled. `ref`: the number they were
-- told. `why`: what staff wrote to those it is about. `told_at`: when whoever reported was told what became of it; `tell_at`: not before.
ALTER TABLE reports ADD COLUMN words TEXT;
ALTER TABLE reports ADD COLUMN mail TEXT;
ALTER TABLE reports ADD COLUMN name TEXT;
ALTER TABLE reports ADD COLUMN ref TEXT;
ALTER TABLE reports ADD COLUMN why TEXT;
ALTER TABLE reports ADD COLUMN told_at INTEGER;
ALTER TABLE reports ADD COLUMN tell_at INTEGER;
-- What was settled before this is told to nobody any more.
UPDATE reports SET told_at = done_at WHERE done_at IS NOT NULL;
CREATE INDEX reports_tell ON reports(done_at) WHERE done_at IS NOT NULL AND told_at IS NULL;
CREATE INDEX reports_mail ON reports(mail) WHERE mail IS NOT NULL;
CREATE INDEX reports_who ON reports(done_at) WHERE mail IS NOT NULL OR name IS NOT NULL;
-- One message out of sight, by staff: to all but who wrote it as one that was deleted.
ALTER TABLE messages ADD COLUMN hidden_at INTEGER;
-- What staff did, all of it, in the order it was done. Nothing takes a line out; of a closed account it says no more whose it was.
CREATE TABLE staff_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by_id TEXT REFERENCES users(id) ON DELETE SET NULL, did TEXT NOT NULL, kind TEXT NOT NULL, about_id TEXT NOT NULL, who_id TEXT REFERENCES users(id) ON DELETE SET NULL, why TEXT);
CREATE INDEX staff_log_who ON staff_log(who_id);
CREATE INDEX staff_log_by ON staff_log(by_id);
-- Somebody shut out says why that is wrong. One at a time; answered by staff, by mail.
CREATE TABLE objections (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, text TEXT NOT NULL, done_at INTEGER, done_by TEXT REFERENCES users(id) ON DELETE SET NULL, back INTEGER, answer TEXT);
CREATE UNIQUE INDEX objections_open ON objections(user_id) WHERE done_at IS NULL;
CREATE INDEX objections_user ON objections(user_id);
CREATE INDEX objections_by ON objections(done_by);
