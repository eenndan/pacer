-- (SRV-98) Browsers an account was signed in with: they have a share of its codes that no stranger can use up, and any other one is told of by mail. `hash`: of a secret in a cookie that
-- outlives signing out. The secret is another after each sign-in there; `id` stays,
-- and the share hangs on it. Forgotten 400 days after the last sign-in, with "Sign out" of that device, and with the account.
CREATE TABLE known (id TEXT NOT NULL, hash TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (hash, user_id)) WITHOUT ROWID;
CREATE INDEX known_user ON known(user_id, at);
ALTER TABLE sessions ADD COLUMN known TEXT;
CREATE INDEX sessions_known ON sessions(known) WHERE known IS NOT NULL;
-- Who asked for a code, as a keyed hash: three are alive for each who asks, not for all together.
ALTER TABLE codes ADD COLUMN asker TEXT;
