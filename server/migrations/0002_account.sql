-- Accounts (SRV-2). `fresh`: a new one whose name and handle were made up; the page asks for them.
ALTER TABLE users ADD COLUMN fresh INTEGER NOT NULL DEFAULT 0;
-- Whose code or challenge it is, where somebody was signed in when it was made: nobody else can use it.
ALTER TABLE codes ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX codes_hash ON codes(hash);
-- Mail that was not sent: on a developer's machine alone (src/mail.ts), and the last of it.
CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT NOT NULL, subject TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX outbox_to ON outbox(to_email, id);
-- What goes when a person goes (and what `takeOut` reads): without these every row deleted reads the whole of these tables.
CREATE INDEX IF NOT EXISTS comments_reply ON comments(reply_to);
CREATE INDEX IF NOT EXISTS tried_lap ON tried(lap_id);
CREATE INDEX IF NOT EXISTS goals_lap ON goals(lap_id);
CREATE INDEX IF NOT EXISTS reactions_by ON reactions(by_id);
CREATE INDEX IF NOT EXISTS tracks_by ON tracks(added_by);
CREATE INDEX IF NOT EXISTS clubs_by ON clubs(made_by);
CREATE INDEX IF NOT EXISTS challenges_by ON challenges(made_by);
CREATE INDEX IF NOT EXISTS challenges_club ON challenges(club_id);
CREATE INDEX IF NOT EXISTS reports_about ON reports(kind, about_id);
CREATE INDEX IF NOT EXISTS analysis_comments_by ON analysis_comments(author_id);
CREATE INDEX IF NOT EXISTS threads_by ON threads(by_id);
CREATE INDEX IF NOT EXISTS messages_by ON messages(by_id);
CREATE INDEX IF NOT EXISTS duel_words_by ON duel_words(by_id);
CREATE INDEX IF NOT EXISTS review_asks_lap ON review_asks(lap_id);
CREATE INDEX IF NOT EXISTS review_asks_vs ON review_asks(vs_id);
CREATE INDEX IF NOT EXISTS story_seen_user ON story_seen(user_id);
CREATE INDEX IF NOT EXISTS highlights_by ON highlights(by_id);
CREATE INDEX IF NOT EXISTS collection_items_lap ON collection_items(lap_id);
CREATE INDEX IF NOT EXISTS guesses_user ON guesses(user_id);
CREATE INDEX IF NOT EXISTS news_who ON news(who_id);
