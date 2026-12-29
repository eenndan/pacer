-- A review that is put right after it was sent, and one that nobody asked for (SRV-97.20, SRV-97.21).
ALTER TABLE reviews ADD COLUMN changed_at INTEGER;
-- `offered`: the row stands for a review of that lap which its driver did not ask for; `ask` is empty, and it is `by_id` theirs, whose lap it is. Without a review that stands there is nothing to see of it.
ALTER TABLE review_asks ADD COLUMN offered INTEGER NOT NULL DEFAULT 0;
