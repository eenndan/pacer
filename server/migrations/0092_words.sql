-- (SRV-98) What else can be reported by itself, and taken out of sight by staff: a comment under a comparison, words in a duel or in a day, a review. To all but who wrote it as if it were not there.
ALTER TABLE analysis_comments ADD COLUMN hidden_at INTEGER;
ALTER TABLE duel_words ADD COLUMN hidden_at INTEGER;
ALTER TABLE day_words ADD COLUMN hidden_at INTEGER;
ALTER TABLE reviews ADD COLUMN hidden_at INTEGER;
