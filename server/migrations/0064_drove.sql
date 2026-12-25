-- The day a lap was driven (SRV-64), 'YYYY-MM-DD' by its driver's calendar, where they chose to say it: it then belongs to that day and not to that of posting. NULL: they did not, or it was the same day.
-- Its driver alone is ever told it (dress.ts); others only find the lap in a day (domains/talk/days.ts).
ALTER TABLE laps ADD COLUMN drove_on TEXT;
CREATE INDEX laps_drove ON laps(track_id, drove_on) WHERE drove_on IS NOT NULL;
CREATE INDEX laps_drove_own ON laps(author_id, drove_on) WHERE drove_on IS NOT NULL;
