-- How the table of Compare stood where a comparison was posted from (SRV-95): laps beside the two of it and the place where the films stood, as JSON { more?, standsM? }.
-- A lap in it that is gone, or closed to a reader, is left out as it is read.
ALTER TABLE analyses ADD COLUMN stood TEXT;
