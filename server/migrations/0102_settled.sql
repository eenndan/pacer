-- (SRV-102) A settled report taken back by whoever made it stays theirs, out of their list and told to them no more: without that, to take it back was a way to open again what staff had settled. `unseen`: what it
-- is about was closed or gone as it was settled, so staff did not have it before them, and it may be reported anew once it is there again.
ALTER TABLE reports ADD COLUMN undone_at INTEGER;
ALTER TABLE reports ADD COLUMN unseen INTEGER;
