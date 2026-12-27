-- What the maker of a club says to everybody in it, and one answer of each (SRV-99): whether they come, a line of words, or both. Read by those who are in, by nobody else.
-- `on_date`, `at_time`: the day it asks about, as the track's own clock has it; without a day it asks nothing.
-- `asked_again_at`: when those who had not answered were reminded last.
CREATE TABLE club_posts (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, text TEXT NOT NULL,
  on_date TEXT, at_time TEXT, track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL, hidden_at INTEGER, asked_again_at INTEGER);
CREATE INDEX club_posts_of ON club_posts(club_id, at DESC);
CREATE INDEX club_posts_by ON club_posts(by_id);
CREATE INDEX club_posts_track ON club_posts(track_id) WHERE track_id IS NOT NULL;
CREATE TABLE club_answers (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES club_posts(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, yes INTEGER, text TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL, hidden_at INTEGER, UNIQUE (post_id, user_id));
CREATE INDEX club_answers_by ON club_answers(user_id);
-- Who wants none of it in Activity; it stands on the club's page all the same.
ALTER TABLE club_members ADD COLUMN quiet_at INTEGER;
