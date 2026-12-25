-- Comparisons, reviews, the puzzle (SRV-8). What hangs on a row without being tied to it goes with it, also when the row went with a deleted lap or account.
CREATE INDEX review_asks_new ON review_asks(at DESC);
CREATE INDEX blobs_used ON blobs(used_by) WHERE used_by IS NOT NULL;
CREATE TRIGGER analyses_gone AFTER DELETE ON analyses BEGIN
  UPDATE blobs SET used_by = NULL, at = 0 WHERE key = OLD.sound_key;
  DELETE FROM marks WHERE what = 'analysis-like' AND of_id = OLD.id;
  DELETE FROM news WHERE key = 'analysis:' || OLD.id;
END;
CREATE TRIGGER reviews_gone AFTER DELETE ON reviews BEGIN
  UPDATE blobs SET used_by = NULL, at = 0 WHERE key = OLD.sound_key;
  DELETE FROM marks WHERE what = 'review-helped' AND of_id = OLD.id;
  DELETE FROM marks WHERE what = 'note-done' AND of_id > OLD.id || '-' AND of_id < OLD.id || '.';
  DELETE FROM news WHERE key = 'reviewed:' || OLD.id;
END;
CREATE TRIGGER review_asks_gone AFTER DELETE ON review_asks BEGIN
  DELETE FROM news WHERE key = 'review-asked:' || OLD.id;
END;
CREATE INDEX news_key ON news(key);
