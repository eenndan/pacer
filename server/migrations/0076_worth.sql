-- What a comment is worth in the order "Top" (web/src/social/Comments.tsx: its likes, twice its answers, what was felt about it), kept as it changes (SRV-75;
-- docs/research/many-drivers.md): of a lap with thousands of comments the first are read, not all of them. As everybody has it; who is blocked still counts in the order.
ALTER TABLE comments ADD COLUMN worth INTEGER NOT NULL DEFAULT 0;
UPDATE comments SET worth = likes WHERE likes <> 0;
UPDATE comments SET worth = worth + 2 * n FROM (SELECT reply_to AS top, COUNT(*) AS n FROM comments WHERE reply_to IS NOT NULL AND gone_at IS NULL AND hidden_at IS NULL GROUP BY reply_to) x WHERE comments.id = x.top;
UPDATE comments SET worth = worth + n FROM (SELECT substr(of_id, 9) AS top, COUNT(*) AS n FROM reactions WHERE of_id >= 'comment:' AND of_id < 'comment;' GROUP BY of_id) x WHERE comments.id = x.top;
CREATE INDEX comments_worth ON comments(lap_id, worth DESC, created_at DESC, id DESC) WHERE reply_to IS NULL;
CREATE INDEX comments_placed ON comments(lap_id, worth DESC, created_at DESC, id DESC) WHERE reply_to IS NULL AND at_m IS NOT NULL;
CREATE INDEX comments_along ON comments(lap_id, COALESCE(at_m, 1e12), created_at DESC, id DESC) WHERE reply_to IS NULL;
CREATE TRIGGER worth_liked AFTER UPDATE OF likes ON comments WHEN new.likes <> old.likes BEGIN UPDATE comments SET worth = worth + new.likes - old.likes WHERE id = new.id; END;
CREATE TRIGGER worth_answered AFTER INSERT ON comments WHEN new.reply_to IS NOT NULL AND new.gone_at IS NULL AND new.hidden_at IS NULL BEGIN UPDATE comments SET worth = worth + 2 WHERE id = new.reply_to; END;
CREATE TRIGGER worth_unanswered AFTER DELETE ON comments WHEN old.reply_to IS NOT NULL AND old.gone_at IS NULL AND old.hidden_at IS NULL BEGIN UPDATE comments SET worth = worth - 2 WHERE id = old.reply_to; END;
CREATE TRIGGER worth_reanswered AFTER UPDATE OF gone_at, hidden_at ON comments WHEN new.reply_to IS NOT NULL AND (new.gone_at IS NULL AND new.hidden_at IS NULL) <> (old.gone_at IS NULL AND old.hidden_at IS NULL)
BEGIN UPDATE comments SET worth = worth + CASE WHEN new.gone_at IS NULL AND new.hidden_at IS NULL THEN 2 ELSE -2 END WHERE id = new.reply_to; END;
CREATE TRIGGER worth_felt AFTER INSERT ON reactions WHEN new.of_id >= 'comment:' AND new.of_id < 'comment;' BEGIN UPDATE comments SET worth = worth + 1 WHERE id = substr(new.of_id, 9); END;
CREATE TRIGGER worth_unfelt AFTER DELETE ON reactions WHEN old.of_id >= 'comment:' AND old.of_id < 'comment;' BEGIN UPDATE comments SET worth = worth - 1 WHERE id = substr(old.of_id, 9); END;
