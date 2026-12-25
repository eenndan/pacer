-- The terms and the privacy text (SRV-22): when a person accepted them last, which version, and from how many years on they said to be. Empty where none are set.
ALTER TABLE users ADD COLUMN texts_at INTEGER;
ALTER TABLE users ADD COLUMN texts_version TEXT;
ALTER TABLE users ADD COLUMN texts_age INTEGER;
