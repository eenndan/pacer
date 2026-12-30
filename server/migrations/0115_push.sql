-- Browsers that want a notice while Pacer is closed (SRV-99.37): the address their maker gave them for it, which knows nobody by name. It hangs on the session, so signing out, on that device or from another, ends it.
-- `looked_at`: when what is new was looked through for it last, rung or not: whom nothing rings for would else be looked at first each time, before all others.
CREATE TABLE pushes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, endpoint TEXT NOT NULL, at INTEGER NOT NULL, sent_at INTEGER NOT NULL DEFAULT 0, looked_at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX pushes_user ON pushes(user_id);
CREATE INDEX pushes_session ON pushes(session_id);
-- When it last took another name: on a locked screen stands only the one it had as the reader followed, or joined.
ALTER TABLE users ADD COLUMN named_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE clubs ADD COLUMN named_at INTEGER NOT NULL DEFAULT 0;
