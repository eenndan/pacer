-- (SRV-99) What somebody waits for an answer to stands over Activity and keeps a mark on the bell until it is answered. It is looked for among all one was ever told; so these few kinds have an index of their own.
CREATE INDEX news_asks ON news(user_id, at) WHERE kind IN ('review-asked', 'duel', 'day', 'club');
