-- (SRV-99) What somebody waits for an answer to stands over Activity and keeps a mark on the bell until it is answered. It is looked for among all one was ever told; so what can wait has an index of its own.
-- Of what a club is told only what asks about a day does: thirty lines of news were read for each that asks.
UPDATE news SET data = json_set(data, '$.asks', 1) WHERE kind = 'club' AND EXISTS (SELECT 1 FROM club_posts p WHERE p.id = json_extract(news.data, '$.post') AND p.on_date IS NOT NULL);
CREATE INDEX news_asks ON news(user_id, at) WHERE kind IN ('review-asked', 'duel', 'day') OR json_extract(data, '$.asks') = 1;
