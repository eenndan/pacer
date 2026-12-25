-- What hangs on a comment goes with it, however it goes: the clean-up, its lap, what it answers, its writer's account. And what the undoing of a thing looks up.
CREATE INDEX IF NOT EXISTS news_key ON news(key);
CREATE INDEX IF NOT EXISTS comments_reply ON comments(reply_to) WHERE reply_to IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_open ON reports(at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS reports_about ON reports(kind, about_id);
CREATE INDEX IF NOT EXISTS users_name ON users(name COLLATE NOCASE);
CREATE TRIGGER comments_after AFTER DELETE ON comments
BEGIN
  DELETE FROM marks WHERE what = 'comment-like' AND of_id = OLD.id;
  DELETE FROM reactions WHERE of_id = 'comment:' || OLD.id;
  DELETE FROM news WHERE key = 'comment:' || OLD.id;
END;
