-- (SRV-12) Addresses of accounts that were shut by staff and then closed by their owner: no new account with them for 180 days. `hash` is keyed with a secret
-- that is not in the database (codes.ts `keyed`), and nothing says whose it was.
CREATE TABLE shut_out (hash TEXT PRIMARY KEY, ends_at INTEGER NOT NULL) WITHOUT ROWID;
