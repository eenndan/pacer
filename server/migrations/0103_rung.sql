-- Every line may be run a second time, should it have been cut off between two.
-- Told once is told (SRV-102). A like, a follow, a reaction, a lap that goes past one's own: taken back it is no news any more, and done again it was new again, so that one person could ring another's bell for as long
-- as they liked. When something was told first is kept here for a week after it is gone, and told again it stands where it stood. `what`: its key; of a lap that went past, the lap it went past, for the quicker one is another each time.
CREATE TABLE IF NOT EXISTS rung (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, who_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, what TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, who_id, what)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rung_who ON rung(who_id);
CREATE INDEX IF NOT EXISTS rung_at ON rung(at);
CREATE TRIGGER IF NOT EXISTS news_gone AFTER DELETE ON news WHEN OLD.kind IN ('like', 'follow', 'reaction', 'mention', 'analysis', 'beaten', 'rival', 'passed') AND OLD.at > unixepoch() * 1000 - 604800000 AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) AND EXISTS (SELECT 1 FROM users WHERE id = OLD.who_id) BEGIN
  INSERT INTO rung (user_id, who_id, what, at) VALUES (OLD.user_id, OLD.who_id, CASE WHEN OLD.kind IN ('beaten', 'rival', 'passed') THEN 'past:' || json_extract(OLD.data, '$.lap') ELSE OLD.key END, OLD.at) ON CONFLICT (user_id, who_id, what) DO UPDATE SET at = MIN(at, excluded.at);
END;
CREATE TRIGGER IF NOT EXISTS news_again AFTER INSERT ON news WHEN NEW.kind IN ('like', 'follow', 'reaction', 'mention', 'analysis', 'beaten', 'rival', 'passed') AND EXISTS (SELECT 1 FROM rung WHERE user_id = NEW.user_id AND who_id = NEW.who_id AND what = CASE WHEN NEW.kind IN ('beaten', 'rival', 'passed') THEN 'past:' || json_extract(NEW.data, '$.lap') ELSE NEW.key END AND at < NEW.at) BEGIN
  UPDATE news SET at = (SELECT at FROM rung WHERE user_id = NEW.user_id AND who_id = NEW.who_id AND what = CASE WHEN NEW.kind IN ('beaten', 'rival', 'passed') THEN 'past:' || json_extract(NEW.data, '$.lap') ELSE NEW.key END) WHERE id = NEW.id;
END;
