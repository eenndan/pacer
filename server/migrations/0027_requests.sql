-- When a person last had the list of their message requests open (SRV-27): the dot on Messages is for those that came after.
ALTER TABLE users ADD COLUMN asks_seen_at INTEGER NOT NULL DEFAULT 0;
