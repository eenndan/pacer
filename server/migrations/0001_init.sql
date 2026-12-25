-- The whole store (SRV-1). Times are epoch ms, laps seconds, places metres, as in web/src/social/contracts.ts. JSON columns hold what is only ever read whole.
-- A row somebody deleted is deleted; `gone_at` marks what an Undo may bring back, and the clean-up (src/cron.ts) takes it away for good.
PRAGMA foreign_keys = ON;

-- ---- people ------------------------------------------------------------------------------------------------
CREATE TABLE users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, avatar_seed INTEGER NOT NULL DEFAULT 0, bio TEXT NOT NULL DEFAULT '', home_track_id TEXT, vehicle_class TEXT, kart TEXT,
  email TEXT UNIQUE, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL DEFAULT 0, staff INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0, banned_at INTEGER,
  visibility_first TEXT NOT NULL DEFAULT 'public', comments_for TEXT NOT NULL DEFAULT 'everyone', compare_for TEXT NOT NULL DEFAULT 'everyone', messages_for TEXT NOT NULL DEFAULT 'following'
);
-- What a person can sign in with. Of a session only the hash of its secret is kept.
CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, made_at INTEGER NOT NULL, used_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, device TEXT NOT NULL DEFAULT '');
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE passkeys (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT, name TEXT NOT NULL DEFAULT '', made_at INTEGER NOT NULL, used_at INTEGER);
CREATE INDEX passkeys_user ON passkeys(user_id);
CREATE TABLE codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, made_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, purpose TEXT NOT NULL DEFAULT 'sign-in', data TEXT);
CREATE INDEX codes_email ON codes(email, made_at);
-- follow, mute, block, rival: by_id about to_id.
CREATE TABLE ties (kind TEXT NOT NULL, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (kind, by_id, to_id)) WITHOUT ROWID;
CREATE INDEX ties_to ON ties(kind, to_id, at);

-- ---- laps ---------------------------------------------------------------------------------------------------
CREATE TABLE tracks (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, country TEXT NOT NULL DEFAULT '', length_m REAL NOT NULL, outline TEXT NOT NULL, added_by TEXT REFERENCES users(id) ON DELETE SET NULL, added_at INTEGER NOT NULL, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE laps (
  id TEXT PRIMARY KEY, author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks(id), lap_time_s REAL NOT NULL, created_at INTEGER NOT NULL, edited_at INTEGER,
  vehicle_class TEXT NOT NULL, conditions TEXT NOT NULL, visibility TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', mentions TEXT, setup TEXT, weight_kg REAL, weight_for TEXT NOT NULL DEFAULT 'private',
  sectors TEXT NOT NULL, session TEXT, level_s REAL, demo INTEGER NOT NULL DEFAULT 0,
  media_state TEXT, media_line TEXT, media_at INTEGER, poster_key TEXT, clip_key TEXT, clip TEXT,          -- clip: ClipFigures without its `t`, which is in lap_data
  likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0,   -- counted in the batch that changes them
  kept_by TEXT REFERENCES users(id) ON DELETE CASCADE, said_by TEXT,                                          -- out of a file: whose copy, and its author as the file says (JSON)
  hidden_at INTEGER, gone_at INTEGER
);
CREATE INDEX laps_new ON laps(created_at DESC, id) WHERE gone_at IS NULL;
CREATE INDEX laps_author ON laps(author_id, created_at DESC);
CREATE INDEX laps_board ON laps(track_id, vehicle_class, lap_time_s, created_at) WHERE gone_at IS NULL;
CREATE INDEX laps_track ON laps(track_id, created_at DESC);
CREATE INDEX laps_kept ON laps(kept_by) WHERE kept_by IS NOT NULL;
-- The columns of a lap: too long to be read with every list. The telemetry in full is in R2, `laps/<id>/telemetry.json`.
CREATE TABLE lap_data (lap_id TEXT PRIMARY KEY REFERENCES laps(id) ON DELETE CASCADE, trace TEXT NOT NULL, clip_t TEXT, corners TEXT);
CREATE TABLE lap_keys (user_id TEXT NOT NULL, key TEXT NOT NULL, lap_id TEXT NOT NULL, PRIMARY KEY (user_id, key)) WITHOUT ROWID;
-- like, save, of a lap; like of a comment or an analysis; also what helped in a review. `what`: 'lap-like' 'lap-save' 'comment-like' 'analysis-like' 'note-done' 'review-helped'.
CREATE TABLE marks (what TEXT NOT NULL, of_id TEXT NOT NULL, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (what, of_id, by_id)) WITHOUT ROWID;
CREATE INDEX marks_by ON marks(what, by_id, at DESC);
CREATE TABLE comments (
  id TEXT PRIMARY KEY, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, created_at INTEGER NOT NULL, edited_at INTEGER,
  at_m REAL, to_m REAL, vs TEXT, drawing TEXT, reply_to TEXT REFERENCES comments(id) ON DELETE CASCADE, mentions TEXT, answered INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0, hidden_at INTEGER, gone_at INTEGER, gone_with TEXT
);
CREATE INDEX comments_lap ON comments(lap_id, created_at);
CREATE INDEX comments_author ON comments(author_id, created_at);
CREATE TABLE tried (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, corners TEXT NOT NULL, of INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, lap_id)) WITHOUT ROWID;
CREATE TABLE goals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks(id), vehicle_class TEXT NOT NULL, target_s REAL NOT NULL, set_at INTEGER NOT NULL, lap_id TEXT);
CREATE INDEX goals_user ON goals(user_id);
-- One reaction a person: of 'comment:<id>', 'message:<id>', 'story:<id>'; and on a stretch of a lap, 'place:<lap>:<bin>' with at_m.
CREATE TABLE reactions (of_id TEXT NOT NULL, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, what TEXT NOT NULL, at_m REAL, at INTEGER NOT NULL, PRIMARY KEY (of_id, by_id)) WITHOUT ROWID;

-- ---- groups -------------------------------------------------------------------------------------------------
CREATE TABLE clubs (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, about TEXT NOT NULL DEFAULT '', home_track_id TEXT, made_by TEXT REFERENCES users(id) ON DELETE SET NULL, made_at INTEGER NOT NULL, note TEXT, data TEXT, sample INTEGER NOT NULL DEFAULT 0, hidden_at INTEGER);
CREATE TABLE club_members (club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, joined_at INTEGER NOT NULL, left_at INTEGER, PRIMARY KEY (club_id, user_id)) WITHOUT ROWID;
CREATE INDEX club_members_user ON club_members(user_id);
CREATE TABLE challenges (id TEXT PRIMARY KEY, title TEXT NOT NULL, track_id TEXT NOT NULL REFERENCES tracks(id), vehicle_class TEXT NOT NULL, conditions TEXT, club_id TEXT REFERENCES clubs(id) ON DELETE CASCADE, made_by TEXT REFERENCES users(id) ON DELETE SET NULL, made_at INTEGER NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, result TEXT, sample INTEGER NOT NULL DEFAULT 0, hidden_at INTEGER);
CREATE INDEX challenges_end ON challenges(ends_at);
CREATE TABLE hidden_groups (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id)) WITHOUT ROWID;
CREATE TABLE reports (id TEXT PRIMARY KEY, by_id TEXT REFERENCES users(id) ON DELETE SET NULL, kind TEXT NOT NULL, about_id TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL, was TEXT NOT NULL, done_at INTEGER, done_by TEXT, outcome TEXT, UNIQUE (by_id, kind, about_id));

-- ---- the community (web/src/community/types.ts) ----------------------------------------------------------------
CREATE TABLE analyses (id TEXT PRIMARY KEY, author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', a_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, b_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, notes TEXT NOT NULL, talk TEXT, sound_key TEXT, visibility TEXT NOT NULL, answers TEXT, created_at INTEGER NOT NULL, edited_at INTEGER, likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, hidden_at INTEGER);
CREATE INDEX analyses_new ON analyses(created_at DESC);
CREATE INDEX analyses_author ON analyses(author_id, created_at DESC);
CREATE INDEX analyses_a ON analyses(a_id);
CREATE INDEX analyses_b ON analyses(b_id);
CREATE INDEX analyses_answers ON analyses(answers);
CREATE TABLE analysis_comments (id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE, author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, at_m REAL, at INTEGER NOT NULL);
CREATE INDEX analysis_comments_of ON analysis_comments(analysis_id, at);
CREATE TABLE threads (id TEXT PRIMARY KEY, by_id TEXT REFERENCES users(id) ON DELETE SET NULL, name TEXT, pair TEXT UNIQUE, made_at INTEGER NOT NULL, last_at INTEGER NOT NULL);   -- pair: '<id>|<id>' of a conversation of two, sorted
CREATE TABLE thread_people (thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, seen_at INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, left_at INTEGER, request INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (thread_id, user_id)) WITHOUT ROWID;
CREATE INDEX thread_people_user ON thread_people(user_id);
CREATE TABLE messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, text TEXT NOT NULL, attach TEXT, talk TEXT, sound_key TEXT, reply_to TEXT, gone_at INTEGER);
CREATE INDEX messages_thread ON messages(thread_id, at DESC);
CREATE TABLE duels (id TEXT PRIMARY KEY, from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, track_id TEXT NOT NULL REFERENCES tracks(id), vehicle_class TEXT NOT NULL, conditions TEXT, format TEXT NOT NULL, days INTEGER NOT NULL, asked_at INTEGER NOT NULL, answered_at INTEGER, yes INTEGER, ends_at INTEGER NOT NULL, result TEXT);
CREATE INDEX duels_from ON duels(from_id);
CREATE INDEX duels_to ON duels(to_id);
CREATE INDEX duels_end ON duels(ends_at) WHERE result IS NULL;
CREATE TABLE duel_words (id TEXT PRIMARY KEY, duel_id TEXT NOT NULL REFERENCES duels(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX duel_words_of ON duel_words(duel_id, at);
CREATE TABLE review_asks (id TEXT PRIMARY KEY, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, vs_id TEXT, ask TEXT NOT NULL, corners TEXT NOT NULL, club_id TEXT, anyone INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, closed_at INTEGER);
CREATE INDEX review_asks_by ON review_asks(by_id, at DESC);
CREATE TABLE review_people (ask_id TEXT NOT NULL REFERENCES review_asks(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (ask_id, user_id)) WITHOUT ROWID;
CREATE INDEX review_people_user ON review_people(user_id);
CREATE TABLE reviews (id TEXT PRIMARY KEY, ask_id TEXT NOT NULL REFERENCES review_asks(id) ON DELETE CASCADE, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, notes TEXT NOT NULL, first INTEGER NOT NULL, summary TEXT NOT NULL, spoken TEXT, sound_key TEXT, gone_at INTEGER);
CREATE INDEX reviews_ask ON reviews(ask_id);
CREATE INDEX reviews_by ON reviews(by_id);
CREATE TABLE stories (id TEXT PRIMARY KEY, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, until INTEGER NOT NULL, body TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, hidden_at INTEGER);
CREATE INDEX stories_by ON stories(by_id, at DESC);
CREATE INDEX stories_until ON stories(until);
CREATE TABLE story_seen (story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, vote INTEGER, PRIMARY KEY (story_id, user_id)) WITHOUT ROWID;
CREATE TABLE highlights (id TEXT PRIMARY KEY, by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, stories TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE collections (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX collections_owner ON collections(owner_id);
CREATE TABLE collection_items (collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE, lap_id TEXT NOT NULL REFERENCES laps(id) ON DELETE CASCADE, note TEXT, at INTEGER NOT NULL, PRIMARY KEY (collection_id, lap_id)) WITHOUT ROWID;
CREATE TABLE puzzles (day INTEGER PRIMARY KEY, a_id TEXT, b_id TEXT, data TEXT NOT NULL);
CREATE TABLE guesses (day INTEGER NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, quicker TEXT NOT NULL, corner INTEGER, at INTEGER NOT NULL, PRIMARY KEY (day, user_id)) WITHOUT ROWID;

-- ---- what is told, and what is kept for a person alone ------------------------------------------------------------
-- An item of Activity: what happened to `user_id`. `key` holds the same thing said twice to one row. Its words are made when read (domains/activity.ts).
CREATE TABLE news (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, who_id TEXT REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', UNIQUE (user_id, key));
CREATE INDEX news_user ON news(user_id, at DESC);
-- The page's own records (session card, focus corners, drafts, settings), so that they are on every device: web/src/community/store.ts collections that no table above has.
CREATE TABLE kept (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, c TEXT NOT NULL, id TEXT NOT NULL, v TEXT, at INTEGER NOT NULL, PRIMARY KEY (user_id, c, id)) WITHOUT ROWID;
CREATE INDEX kept_at ON kept(user_id, at);
-- Bytes in R2 and whose they are. One nobody refers to an hour after it came is cleaned away.
CREATE TABLE blobs (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, at INTEGER NOT NULL, used_by TEXT);
CREATE INDEX blobs_user ON blobs(user_id);
CREATE INDEX blobs_unused ON blobs(at) WHERE used_by IS NULL;
CREATE TABLE limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, ends_at INTEGER NOT NULL) WITHOUT ROWID;
