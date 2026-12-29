-- Browsers that want a notice while Pacer is closed (SRV-99.37): the address their maker gave them for it, which knows nobody by name. It hangs on the session, so signing out, on that device or from another, ends it.
CREATE TABLE pushes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, endpoint TEXT NOT NULL, at INTEGER NOT NULL, sent_at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX pushes_user ON pushes(user_id);
CREATE INDEX pushes_session ON pushes(session_id);
CREATE INDEX pushes_sent ON pushes(sent_at);
