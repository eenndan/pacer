-- Who comes to a day a club plans (SRV-97): each member's own answer, yes or no, once a day; taken back it is gone, and it goes with the day and with the driver. What a club's head says to all is a
-- row of club_things ('word'), beside its days and notes.
CREATE TABLE IF NOT EXISTS club_coming (thing_id TEXT NOT NULL REFERENCES club_things(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, yes INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (thing_id, user_id)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS club_coming_by ON club_coming(user_id);
