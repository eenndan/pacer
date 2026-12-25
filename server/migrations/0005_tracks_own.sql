-- One's own laps of a class at a track, whoever may see them, in the words of `ownLaps` (src/goals.ts): goals, whom to learn from, where a lap stands.
CREATE INDEX laps_own ON laps(author_id, track_id, vehicle_class, lap_time_s, created_at, id) WHERE gone_at IS NULL AND kept_by IS NULL AND demo = 0;
