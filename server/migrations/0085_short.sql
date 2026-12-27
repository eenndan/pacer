-- A lap's trace and clocks in the short form (SRV-99; src/short.ts, docs/research/many-drivers.md): whether the clean-up has made this lap's short yet (1: it did, or cannot). Whoever writes a lap has nothing
-- to do, the Worker from before this included: what is written is long, and its turn comes.
ALTER TABLE lap_data ADD COLUMN short INTEGER NOT NULL DEFAULT 0;
CREATE INDEX lap_data_long ON lap_data(lap_id) WHERE short = 0;
-- A film, or a clock read for the first time, came after that.
CREATE TRIGGER lap_data_filmed AFTER UPDATE OF clip_t ON lap_data WHEN new.short = 1 AND new.clip_t IS NOT old.clip_t AND substr(new.clip_t, 1, 1) = '[' BEGIN UPDATE lap_data SET short = 0 WHERE lap_id = new.lap_id; END;
CREATE TRIGGER lap_clocks_in AFTER INSERT ON lap_clocks WHEN substr(new.steps, 1, 1) = '[' BEGIN UPDATE lap_data SET short = 0 WHERE lap_id = new.lap_id AND short = 1; END;
