-- (SRV-102) Who closes their account is out of everybody's sight at once, as somebody staff has shut out is (`banned_at`), and has `leaves_at` to change their mind; then the row goes, and all with it.
-- `staff_shut`: staff shut it as well, while it was closed. Then there is no way back by oneself, and what outlives a shut account (`shut_out`) outlives it.
ALTER TABLE users ADD COLUMN leaves_at INTEGER;
ALTER TABLE users ADD COLUMN staff_shut INTEGER NOT NULL DEFAULT 0;
CREATE INDEX users_leaving ON users(leaves_at) WHERE leaves_at IS NOT NULL;
-- What such a one did at others' and what counts there goes from its table at once: whom they follow, what they liked. Here it waits for them, row by row, and nothing else reads it.
CREATE TABLE set_aside (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, what TEXT NOT NULL, v TEXT NOT NULL);
CREATE INDEX set_aside_whose ON set_aside(user_id, what);
