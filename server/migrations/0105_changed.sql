-- (SRV-99) What a club was told can be changed where it stands. `changed_at`: when last; `moved_at`: when to another date.
-- An answer is to a day: `on_date`, `at_time`, `track_id` are what it was asked for when they said whether they come. "I'm coming" to another date than the one it asks for now does not count (SRV-99.20); and what each has to
-- be told is what is another than what they answered to.
ALTER TABLE club_posts ADD COLUMN changed_at INTEGER;
ALTER TABLE club_posts ADD COLUMN moved_at INTEGER;
ALTER TABLE club_answers ADD COLUMN on_date TEXT;
ALTER TABLE club_answers ADD COLUMN at_time TEXT;
ALTER TABLE club_answers ADD COLUMN track_id TEXT;
UPDATE club_answers SET (on_date, at_time, track_id) = (SELECT on_date, at_time, track_id FROM club_posts WHERE id = club_answers.post_id) WHERE yes IS NOT NULL;
