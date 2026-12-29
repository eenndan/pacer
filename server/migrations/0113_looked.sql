-- Who says that they looked at a collection (SRV-98.25): their own word, by a press, and theirs to take back. That somebody opened it is noted nowhere.
CREATE TABLE collection_looked (collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (collection_id, user_id)) WITHOUT ROWID;
CREATE INDEX collection_looked_by ON collection_looked(user_id);
