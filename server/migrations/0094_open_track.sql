-- How many people have a lap that ranks (`ranks` of src/see.ts, as `boards` counts them) at a track: with one, everybody may know of the track. A list of clubs tells where each is at home only where the
-- reader knows of it, and asked for a lap at each of 200 homes: 800 rows a list (SRV-98). Kept on the track, which the list reads for its name as it is. Moved as a driver's first such lap comes and
-- as their last one goes, whether that is posted, taken back, made private or hidden. A reader who does not see as many people as drove there asks at that track itself.
ALTER TABLE tracks ADD COLUMN driven INTEGER NOT NULL DEFAULT 0;
UPDATE tracks SET driven = b.drivers FROM boards b WHERE b.track_id = tracks.id AND b.vehicle_class = '' AND b.drivers > 0;
CREATE TRIGGER boards_driven AFTER UPDATE OF drivers ON boards WHEN new.vehicle_class = '' AND new.drivers <> old.drivers BEGIN UPDATE tracks SET driven = new.drivers WHERE id = new.track_id; END;
